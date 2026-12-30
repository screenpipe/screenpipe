// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use crate::window::{focus_window, GatedWindowPlacement};
use screenpipe_a11y::tree::{create_tree_walker, TreeSnapshot, TreeWalkResult, TreeWalkerConfig};
use std::time::{Duration, Instant};
use tauri::{Listener, Manager, WebviewWindow};
#[cfg(not(target_os = "macos"))]
use tauri_plugin_opener::OpenerExt;

const LABEL: &str = "assistant-handoff";
const QUESTION: &str = "Using screenpipe, summarize what I worked on in the last 5 minutes.";
const LIMIT: Duration = Duration::from_secs(120);

fn same_assistant(s: &TreeSnapshot, assistant: &str) -> bool {
    match s.app_id.as_deref() {
        Some("com.anthropic.claudefordesktop") => assistant == "Claude",
        Some("com.todesktop.230313mzl4w4u92") => assistant == "Cursor",
        Some("com.openai.codex") => assistant == "ChatGPT",
        _ => {
            (assistant == "ChatGPT"
                && s.app_name
                    .trim_end_matches(".exe")
                    .eq_ignore_ascii_case("Codex"))
                || s.app_name
                    .trim_end_matches(".exe")
                    .eq_ignore_ascii_case(assistant)
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn overlay(source: &WebviewWindow) -> tauri::Result<WebviewWindow> {
    let app = source.app_handle();
    let builder = tauri::WebviewWindowBuilder::new(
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
    .visible(false)
    .focusable(false)
    .always_on_top_gated(true)
    .visible_on_all_workspaces_gated(true)
    .focused_gated(false);
    builder.build()
}

#[cfg(not(target_os = "macos"))]
type Pill = WebviewWindow;
#[cfg(target_os = "macos")]
mod native_panel;
#[cfg(target_os = "macos")]
use native_panel::Pill;

fn alive(pill: &Pill) -> bool {
    #[cfg(target_os = "macos")]
    return pill.command(7, 0, 0);
    #[cfg(not(target_os = "macos"))]
    return pill.app_handle().get_webview_window(LABEL).is_some();
}

fn status(pill: &Pill, msg: &str) -> bool {
    #[cfg(target_os = "macos")]
    return pill.status(msg);
    #[cfg(not(target_os = "macos"))]
    return pill.eval(format!("window.statusLine?.('{msg}')")).is_ok();
}

mod placement;
use screenpipe_a11y::tree::foreground_frame;

#[derive(Default)]
struct Anchor {
    last: Option<[f64; 4]>,
    area: Option<([f64; 4], f64)>,
    point: Option<(i32, i32)>,
    field: Option<[f64; 4]>,
}
impl Anchor {
    fn move_to(&mut self, pill: &Pill, to: (i32, i32), steps: u32) -> tauri::Result<()> {
        let from = self.point.unwrap_or(to);
        if self.point == Some(to) {
            return Ok(());
        }
        for i in 1..=steps {
            let (px, py) = placement::glide(from, to, i as f64 / steps as f64);
            #[cfg(target_os = "macos")]
            if !pill.command(1, px, py) {
                return Ok(());
            }
            #[cfg(not(target_os = "macos"))]
            pill.set_position(tauri::PhysicalPosition::new(px, py))?;
            if i < steps {
                std::thread::sleep(Duration::from_millis(16));
            }
        }
        self.point = Some(to);
        Ok(())
    }
    fn guide(&mut self, pill: &Pill, field: Option<[f64; 4]>) -> bool {
        if !alive(pill) {
            return false;
        }
        if let (Some(b), Some((area, scale))) = (field, self.area) {
            if let Some(to) = placement::dock(area, b, scale) {
                let steps = if self.field.is_none() { 26 } else { 6 };
                self.field = Some(b);
                return self.move_to(pill, to, steps).is_ok();
            }
        }
        true
    }
    fn hide(&mut self, pill: &Pill) {
        if self.last.take().is_some() {
            self.point = None;
            self.field = None;
            #[cfg(target_os = "macos")]
            pill.command(3, 0, 0);
            #[cfg(not(target_os = "macos"))]
            let _ = pill.hide();
        }
    }
    fn update(&mut self, pill: &Pill, frame: [f64; 4]) -> tauri::Result<()> {
        if self.last == Some(frame) {
            return Ok(());
        }
        let [x, y, w, h] = frame;
        let mut best = 0.;
        let mut target = None;
        for m in pill.available_monitors()? {
            let a = m.work_area();
            let unit = if cfg!(target_os = "macos") {
                m.scale_factor()
            } else {
                1.
            };
            let left = a.position.x as f64 / unit;
            let top = a.position.y as f64 / unit;
            let width = a.size.width as f64 / unit;
            let height = a.size.height as f64 / unit;
            let overlap = ((x + w).min(left + width) - x.max(left)).max(0.)
                * ((y + h).min(top + height) - y.max(top)).max(0.);
            if overlap > best {
                best = overlap;
                self.area = Some(([left, top, width, height], m.scale_factor() / unit));
                target = Some(placement::position(
                    frame,
                    [left, top, width, height],
                    m.scale_factor() / unit,
                ));
            }
        }
        let Some((px, py)) = target else {
            self.hide(pill);
            return Ok(());
        };
        let mut point = (px, py);
        if let (Some(old), Some(b), Some((area, scale))) =
            (self.last, self.field.as_mut(), self.area)
        {
            b[0] += x - old[0] + (w - old[2]) / 2.;
            b[1] += y - old[1] + h - old[3];
            point = placement::dock(area, *b, scale).unwrap_or(point);
        }
        self.move_to(pill, point, 1)?;
        if self.last.is_none() {
            #[cfg(target_os = "macos")]
            pill.command(2, 0, 0);
            #[cfg(not(target_os = "macos"))]
            pill.show()?;
        }
        self.last = Some(frame);
        Ok(())
    }
}

pub(super) async fn launch(source: WebviewWindow, assistant: String, prompt: String) -> bool {
    if prompt != QUESTION || !crate::window::window_activation_allowed() {
        return false;
    }
    let app = source.app_handle();
    if app.get_webview_window(LABEL).is_some() {
        return false;
    }
    // Only a fixed question enters the URL. Activity is retrieved by the
    // assistant through MCP after the user reviews and sends the draft.
    let (_bundle, base, key) = match assistant.as_str() {
        "Claude" => (
            "com.anthropic.claudefordesktop",
            "claude://claude.ai/new",
            "q",
        ),
        "ChatGPT" => ("com.openai.codex", "codex://threads/new", "prompt"),
        "Cursor" => (
            "com.todesktop.230313mzl4w4u92",
            "cursor://anysphere.cursor-deeplink/prompt",
            "text",
        ),
        _ => return false,
    };
    let Ok(mut url) = tauri::Url::parse(base) else {
        return false;
    };
    url.query_pairs_mut().append_pair(key, QUESTION);
    let route = url.as_str().replace('+', "%20");
    // Prepare the hidden panel before launching the other Space.
    #[cfg(not(target_os = "macos"))]
    let panel = overlay(&source);
    #[cfg(target_os = "macos")]
    let Some(pill) = Pill::reserve(source.clone()) else {
        return false;
    };
    #[cfg(target_os = "macos")]
    let native = matches!(tokio::time::timeout(Duration::from_secs(5),tokio::process::Command::new("/usr/bin/open").args(["-b",_bundle,&route]).kill_on_drop(true).output()).await,Ok(Ok(out)) if out.status.success());
    #[cfg(not(target_os = "macos"))]
    let native = app.opener().open_url(route, None::<&str>).is_ok();
    if !native {
        #[cfg(not(target_os = "macos"))]
        if let Ok(pill) = panel {
            let _ = pill.destroy();
        }
        return false;
    }
    #[cfg(not(target_os = "macos"))]
    let (pill, guard) = {
        let Ok(pill) = panel else {
            return true;
        };
        let origin = source.clone();
        pill.once("back-to-screenpipe", move |_| focus_window(&origin));
        (pill.clone(), pill)
    };
    if std::thread::Builder::new()
        .name("first-question".into())
        .spawn(move || {
            #[cfg(target_os = "macos")]
            pill.command(0, 0, 0);
            monitor(&source, &pill, &assistant, &prompt);
            #[cfg(not(target_os = "macos"))]
            let _ = pill.destroy();
        })
        .is_err()
    {
        #[cfg(not(target_os = "macos"))]
        let _ = guard.destroy();
    }
    true
}

// Native identity permits positioning the guide. No synthetic keystrokes are sent.
fn native_target(assistant: &str) -> Option<u32> {
    #[cfg(target_os = "macos")]
    return objc2::rc::autoreleasepool(|_| {
        let pid = screenpipe_a11y::platform::macos::get_focused_pid_fresh()?;
        let app =
            objc2_app_kit::NSRunningApplication::runningApplicationWithProcessIdentifier(pid)?;
        let bundle = app.bundleIdentifier()?.to_string();
        matches!(
            (assistant, bundle.as_str()),
            ("ChatGPT", "com.openai.codex")
                | ("Cursor", "com.todesktop.230313mzl4w4u92")
                | ("Claude", "com.anthropic.claudefordesktop")
        )
        .then_some(pid as u32)
    });
    #[cfg(not(target_os = "macos"))]
    {
        let _ = assistant;
        None
    }
}

fn monitor(source: &WebviewWindow, pill: &Pill, assistant: &str, prompt: &str) {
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

    let mut seen = false;
    let mut progress = progress::Progress::default();

    let mut anchor = Anchor::default();
    let mut owner = None;
    let mut last_confirmed = start;
    let active = || !source.is_focused().unwrap_or(true);
    while start.elapsed() < LIMIT {
        // Follow drags with geometry only. Keep expensive text walks at the
        // original cadence, and avoid polling the Linux accessibility bus at 20 Hz.
        let delay = Duration::from_millis(if seen { 650 } else { 350 });
        let next = Instant::now() + delay;
        while Instant::now() < next {
            let remaining = next.saturating_duration_since(Instant::now());
            std::thread::sleep(if owner.is_some() && !cfg!(target_os = "linux") {
                remaining.min(Duration::from_millis(50))
            } else {
                remaining
            });
            if !alive(pill) {
                return;
            }
            if let Some(pid) = owner {
                match foreground_frame() {
                    Some((id, b)) if id == pid => {
                        if anchor.update(pill, b).is_err() {
                            return;
                        }
                    }
                    None if native_target(assistant) == Some(pid) => {
                        progress = progress::Progress::default();
                        break;
                    }
                    _ => {
                        anchor.hide(pill);
                        owner = None;
                        progress = progress::Progress::default();
                        break;
                    }
                }
            }
        }
        if (seen || owner.is_some()) && !active() {
            return;
        }
        let target = native_target(assistant);
        if !placement::keep_waiting(target.is_some(), seen, last_confirmed.elapsed().as_secs()) {
            return;
        }
        let before = foreground_frame();
        if let Some(pid) = target {
            last_confirmed = Instant::now();
            if let Some((_, bounds)) = before.filter(|v| v.0 == pid) {
                if anchor.update(pill, bounds).is_err() {
                    return;
                }
                owner = Some(pid);
            }
        }
        // Avoid walking unrelated apps while waiting for the launch.
        use screenpipe_a11y::tree::{check_focused_window_filters, FocusedWindowFilterResult};
        let eligible = matches!(
            check_focused_window_filters(config.clone()),
            Ok(FocusedWindowFilterResult::Allowed { app_name, .. }) if
                app_name.trim_end_matches(".exe").eq_ignore_ascii_case(assistant) ||
                (assistant=="ChatGPT" && app_name.trim_end_matches(".exe").eq_ignore_ascii_case("Codex"))
        );
        let snapshot = if eligible && active() {
            walker.walk_focused_window().ok()
        } else {
            None
        };
        let s = match snapshot {
            Some(TreeWalkResult::Found(s)) if same_assistant(&s, assistant) && active() => s,
            _ => {
                if target.is_none() || native_target(assistant) != target {
                    anchor.hide(pill);
                    owner = None;
                } else {
                    status(pill, "Sign in if needed, then review");
                }
                progress = progress::Progress::default();
                continue;
            }
        };
        let Some((pid, bounds)) =
            foreground_frame().filter(|(id, _)| before.map(|v| v.0) == Some(*id))
        else {
            if target.is_none() || native_target(assistant) != target {
                anchor.hide(pill);
                owner = None;
            }
            progress = progress::Progress::default();
            continue;
        };
        if anchor.update(pill, bounds).is_err() {
            return;
        }
        owner = Some(pid);
        last_confirmed = Instant::now();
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
        let matched = editing || s.text_content.contains(prompt);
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
        if editing {
            if let Some(b) = s
                .nodes
                .iter()
                .find(|n| n.is_focused == Some(true))
                .and_then(|n| n.bounds.as_ref())
            {
                let [x, y, w, h] = bounds;
                anchor.guide(
                    pill,
                    Some([
                        x + w * b.left as f64,
                        y + h * b.top as f64,
                        w * b.width as f64,
                        h * b.height as f64,
                    ]),
                );
            }
        }
        let state = progress.observe(matched, editing, stop, copy, feedback, start.elapsed());
        if state == "waiting" && anchor.field.take().is_some() {
            if let Some((area, scale)) = anchor.area {
                let _ = anchor.move_to(pill, placement::position(bounds, area, scale), 22);
            }
        }
        if state == "return" {
            if active()
                && pill.is_visible().unwrap_or(false)
                && alive(pill)
                && foreground_frame().map(|v| v.0) == owner
            {
                let _ = source.eval("window.dispatchEvent(new Event('screenpipe-first-answer'))");
                focus_window(source);
            }
            return;
        }
        let msg = match state {
            "countdown" => "Returning to Screenpipe…",
            "waiting" => "Waiting for the answer…",
            _ if editing => "Review your question and send",
            _ if matched => "Check the chat for your answer",
            _ => "Sign in or paste if the draft is empty",
        };
        if !status(pill, msg) {
            return;
        }
    }
}

mod progress;
