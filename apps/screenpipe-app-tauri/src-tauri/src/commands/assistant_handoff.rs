// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use crate::window::{focus_window, GatedWindowPlacement};
use screenpipe_a11y::tree::{
    create_tree_walker, fill_assistant_draft, TreeSnapshot, TreeWalkResult, TreeWalkerConfig,
};
use std::time::{Duration, Instant};
use tauri::{Listener, Manager, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

const LABEL: &str = "assistant-handoff";
const QUESTION: &str = "Where did I leave off?";
const LIMIT: Duration = Duration::from_secs(120);

fn same_assistant(s: &TreeSnapshot, assistant: &str) -> bool {
    if let Some(raw) = &s.browser_url {
        let host = if assistant == "Claude" {
            "claude.ai"
        } else {
            "chatgpt.com"
        };
        return tauri::Url::parse(raw)
            .is_ok_and(|u| u.scheme() == "https" && u.host_str() == Some(host));
    }
    match s.app_id.as_deref() {
        Some("com.anthropic.claudefordesktop") => assistant == "Claude",
        Some("com.openai.codex" | "com.openai.chat") => assistant == "ChatGPT",
        _ => s
            .app_name
            .trim_end_matches(".exe")
            .eq_ignore_ascii_case(assistant),
    }
}

fn overlay(source: &WebviewWindow) -> tauri::Result<WebviewWindow> {
    let app = source.app_handle();
    let monitor = source.current_monitor()?;
    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        LABEL,
        tauri::WebviewUrl::App("assistant-handoff.html".into()),
    )
    .title("Screenpipe")
    .inner_size(422., 54.)
    .resizable(false)
    .decorations(false)
    .shadow(false)
    .transparent(true)
    .skip_taskbar(true)
    .focusable(false)
    .always_on_top_gated(true)
    .visible_on_all_workspaces_gated(true)
    .focused_gated(false);
    if let Some(m) = monitor {
        let area = m.work_area();
        let scale = m.scale_factor();
        builder = builder.position(
            (area.position.x as f64 + area.size.width as f64 / 2.) / scale - 211.,
            area.position.y as f64 / scale + 12.,
        );
    }
    builder.build()
}

pub(super) async fn launch(source: WebviewWindow, assistant: String, prompt: String) -> bool {
    if !matches!(assistant.as_str(), "ChatGPT" | "Claude")
        || !prompt.starts_with("Where did I leave off?\n\n")
        || prompt.len() > 2048
        || !crate::window::window_activation_allowed()
    {
        return false;
    }
    let app = source.app_handle();
    if app.get_webview_window(LABEL).is_some() {
        return false;
    }
    let claude = assistant == "Claude";
    let web = if claude {
        "https://claude.ai/new"
    } else {
        "https://chatgpt.com/"
    };
    // Never put activity in process arguments, history, or a URL that can auto-submit.
    #[cfg(target_os = "macos")]
    let native = {
        let (bundle, route) = if claude {
            ("com.anthropic.claudefordesktop", "claude://claude.ai/new")
        } else {
            ("com.openai.codex", "codex://threads/new")
        };
        matches!(tokio::time::timeout(Duration::from_secs(5),tokio::process::Command::new("/usr/bin/open").args(["-b",bundle,route]).kill_on_drop(true).output()).await,Ok(Ok(out)) if out.status.success())
    };
    #[cfg(target_os = "windows")]
    let native = app
        .opener()
        .open_url(
            if claude {
                "claude://claude.ai/new"
            } else {
                "chatgpt://"
            },
            None::<&str>,
        )
        .is_ok();
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let native = false;
    if !native && app.opener().open_url(web, None::<&str>).is_err() {
        return false;
    }
    let Ok(pill) = overlay(&source) else {
        return true;
    };
    let origin = source.clone();
    pill.once("back-to-screenpipe", move |_| focus_window(&origin));
    let guard = pill.clone();
    if std::thread::Builder::new()
        .name("first-question".into())
        .spawn(move || {
            monitor(&source, &pill, &assistant, &prompt);
            let _ = pill.destroy();
        })
        .is_err()
    {
        let _ = guard.destroy();
    }
    true
}

fn monitor(source: &WebviewWindow, pill: &WebviewWindow, assistant: &str, prompt: &str) {
    let start = Instant::now();
    let Ok(Some(settings)) = crate::store::SettingsStore::get(source.app_handle()) else {
        return;
    };
    let rec = settings.recording;
    if rec.disable_vision {
        return;
    }
    let mut config = TreeWalkerConfig {
        ignored_windows: rec.ignored_windows,
        included_windows: rec.included_windows,
        ignored_urls: rec.ignored_urls,
        included_urls: rec.included_urls,
        ignore_incognito_windows: true,
        capture_automation_structure: true,
        capture_app_identity: true,
        walk_timeout: Duration::from_millis(240),
        max_nodes: 2000,
        ..Default::default()
    };
    config.compile_patterns();
    let walker = create_tree_walker(config.clone());
    let mut attempted = false;
    let mut drafted = false;
    let mut seen = false;
    let mut progress = progress::Progress::default();
    let Some(marker) = prompt.lines().filter(|l| !l.is_empty()).nth(2) else {
        return;
    };
    let active = || {
        pill.is_visible().unwrap_or(false)
            && source.is_visible().unwrap_or(false)
            && !source.is_focused().unwrap_or(true)
    };
    while start.elapsed() < LIMIT {
        std::thread::sleep(Duration::from_millis(if seen { 650 } else { 350 }));
        if !pill.is_visible().unwrap_or(false) || !source.is_visible().unwrap_or(false) {
            return;
        }
        // Avoid walking unrelated apps while waiting for the launch.
        use screenpipe_a11y::tree::{check_focused_window_filters, FocusedWindowFilterResult};
        let eligible = matches!(
            check_focused_window_filters(config.clone()),
            Ok(FocusedWindowFilterResult::Allowed { app_name, .. }) if
                app_name.trim_end_matches(".exe").eq_ignore_ascii_case(assistant) ||
                (assistant=="ChatGPT" && app_name.eq_ignore_ascii_case("Codex")) ||
                screenpipe_a11y::url_filter::is_known_browser(&app_name)
        );
        if !eligible {
            if seen || start.elapsed() >= Duration::from_secs(12) {
                return;
            }
            continue;
        }
        let snap = walker.walk_focused_window();
        let s = match snap {
            Ok(TreeWalkResult::Found(s)) if same_assistant(&s, assistant) && active() => s,
            _ if !seen && start.elapsed() < Duration::from_secs(12) => continue,
            _ => return,
        };
        seen = true;
        let mut stop = false;
        let mut copy = false;
        let mut feedback = false;
        let mut editing = false;
        for node in &s.nodes {
            if node.on_screen == Some(false) {
                continue;
            }
            let role = node.role.to_ascii_lowercase();
            if role.contains("button") {
                for label in [
                    Some(node.text.as_str()),
                    node.help_text.as_deref(),
                    node.automation_id.as_deref(),
                ]
                .into_iter()
                .flatten()
                {
                    match label.trim().to_ascii_lowercase().as_str() {
                        "stop"
                        | "stop generating"
                        | "stop streaming"
                        | "stop response"
                        | "stop-button"
                        | "stop generating response" => stop = true,
                        "copy response"
                        | "good response"
                        | "bad response"
                        | "thumbs up"
                        | "thumbs down"
                        | "give positive feedback"
                        | "give negative feedback" => feedback = true,
                        "copy" | "copy message" | "copy-turn-action-button" => copy = true,
                        _ => (),
                    }
                }
            }
            editing |= node.is_focused == Some(true)
                && (node.value.as_deref().unwrap_or("").contains(QUESTION)
                    || node.text.contains(QUESTION));
        }
        let matched = s.text_content.contains(QUESTION) && s.text_content.contains(marker);
        if matched
            && !stop
            && s.nodes.iter().any(|n| {
                n.is_focused == Some(true)
                    && n.value.as_deref().is_some_and(|v| !v.trim().is_empty())
                    && matches!(
                        n.role.to_ascii_lowercase().as_str(),
                        "axtextarea" | "axtextfield" | "edit" | "entry" | "text"
                    )
            })
        {
            editing = true;
        }
        if !attempted
            && !matched
            && !stop
            && !copy
            && !feedback
            && start.elapsed() < Duration::from_secs(7)
        {
            if fill_assistant_draft(assistant, &s, prompt) {
                attempted = true;
                drafted = true;
            }
        }
        if matched || stop || copy || feedback {
            attempted = true;
        }
        let state = progress.observe(matched, editing, stop, copy, feedback, start.elapsed());
        if state == "return" {
            if active() {
                let _ = source.eval("window.dispatchEvent(new Event('screenpipe-first-answer'))");
                focus_window(source);
            }
            return;
        }
        let msg = match state {
            "countdown" => "Returning to Screenpipe…",
            "waiting" => "Waiting for the answer…",
            _ if matched || drafted => "Review your question and send",
            _ if start.elapsed() > Duration::from_secs(6) => "Paste the question and send",
            _ => "Preparing your question…",
        };
        if pill.eval(format!("window.statusLine?.('{msg}')")).is_err() {
            return;
        }
    }
}

mod progress;
