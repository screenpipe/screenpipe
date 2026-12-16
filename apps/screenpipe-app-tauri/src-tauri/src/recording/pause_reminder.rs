// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use super::{
    claim_pause_reminder, recording_access_allowed, RecordingState, SettingsStore,
    RECORDING_CONTROLS_URL,
};
use crate::localization::{ui_format, ui_text};
use crate::notifications::{client, gate, store::NotificationPriority};
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::GlobalShortcutExt;
use tauri_plugin_notification::NotificationExt;

const KIND: &str = "recording_pause_reminder";
const HOUR: Duration = Duration::from_secs(3600);
const DAY_SECONDS: i64 = 86400;

#[derive(Debug, PartialEq)]
enum Surface {
    Home,
    Tray,
    Shortcut,
}

fn surface(
    hidden: bool,
    simplified: bool,
    dormant: bool,
    tray: bool,
    shortcut: bool,
) -> Option<Surface> {
    // Simplified deployments deliberately set both hidden and dormant.
    if hidden && !simplified {
        return None;
    }
    if simplified || dormant {
        if tray {
            Some(Surface::Tray)
        } else if simplified && shortcut {
            Some(Surface::Shortcut)
        } else {
            None
        }
    } else {
        Some(Surface::Home)
    }
}

fn enabled(settings: &SettingsStore) -> bool {
    let capture = &settings.recording;
    let audio = !capture.disable_audio && capture.audio_capture_mode != "disabled";
    (!capture.disable_vision || audio)
        && (!capture.schedule_enabled
            || screenpipe_engine::schedule_monitor::current_record_mode(&capture.schedule_rules)
                .is_some())
        && settings
            .extra
            .get("notificationPrefs")
            .and_then(|prefs| prefs.get("recordingPauseReminders"))
            .and_then(|v| v.as_bool())
            .unwrap_or(true)
}

fn available(last: Option<i64>, now: i64) -> bool {
    last.is_none_or(|last| now.saturating_sub(last) >= DAY_SECONDS)
}

fn destination(app: &AppHandle, settings: &SettingsStore) -> Option<Surface> {
    let simplified = crate::enterprise_policy::is_simplified_ui();
    let dormant = crate::headless::is_dormant();
    let tray = (simplified || dormant)
        && !crate::tray::tray_suppressed_by_policy()
        && !crate::enterprise_policy::is_tray_item_hidden("tray_recording_controls")
        && app.tray_by_id("screenpipe_main").is_some();
    let shortcut = simplified
        && !tray
        && !settings
            .disabled_shortcuts
            .iter()
            .any(|key| matches!(key.as_str(), "start_recording" | "startRecordingShortcut"))
        && crate::shortcuts::parse_shortcut(&settings.start_recording_shortcut)
            .is_ok_and(|key| app.global_shortcut().is_registered(key));
    surface(
        crate::enterprise_policy::is_app_ui_hidden(),
        simplified,
        dormant,
        tray,
        shortcut,
    )
}

fn message(surface: &Surface, shortcut: &str, macos: bool) -> String {
    match surface {
        Surface::Home => {
            ui_text("Ready to record again? Choose Resume all recording in the recording menu.")
        }
        Surface::Tray if macos => {
            ui_text("Open screenpipe in the menu bar and click Paused to resume.")
        }
        Surface::Tray => {
            ui_text("Right-click screenpipe in the system tray and click Paused to resume.")
        }
        Surface::Shortcut => ui_format(
            "Press {shortcut} to resume recording.",
            &[("shortcut", shortcut.to_owned())],
        ),
    }
}

mod capability;
pub(crate) mod panel;
use crate::analytics::AnalyticsManager;
use capability::Capability;
use serde_json::json;
use std::sync::Arc;

fn prefs(settings: &SettingsStore) -> &serde_json::Value {
    settings
        .extra
        .get("notificationPrefs")
        .unwrap_or(&serde_json::Value::Null)
}

fn delay(settings: &SettingsStore) -> Duration {
    match prefs(settings)["recordingPauseMinutes"].as_u64() {
        Some(m @ (30 | 120 | 240)) => Duration::from_secs(m * 60),
        _ => HOUR,
    }
}

fn preference(settings: &SettingsStore) -> &'static str {
    match prefs(settings)["recordingPauseDelivery"].as_str() {
        Some("floating") => "floating",
        Some("system") => "system",
        Some("tray") => "tray",
        _ => "automatic",
    }
}

fn mode() -> &'static str {
    if crate::enterprise_policy::is_simplified_ui() {
        "simplified"
    } else if crate::enterprise_policy::is_app_ui_hidden() {
        "hidden"
    } else if crate::headless::is_dormant() {
        "tray"
    } else {
        "full"
    }
}

fn analytics(app: &AppHandle) -> Option<Arc<AnalyticsManager>> {
    if !crate::analytics::consent_enabled() {
        return None;
    }
    app.try_state::<Arc<AnalyticsManager>>()
        .filter(|a| a.enabled_for_events())
        .map(|a| a.inner().clone())
}

fn event(app: &AppHandle, stage: &'static str, detail: &'static str) {
    if let Some(a) = analytics(app) {
        a.send_event_nonblocking(
            KIND,
            Some(json!({"stage":stage,"detail":detail,"ui_mode":mode()})),
        );
    }
}

pub(crate) fn controls_opened(app: AppHandle) {
    // Both Swift and webview actions converge here after Home opens.
    tauri::async_runtime::spawn(async move {
        event(&app, "interaction", "open_controls");
    });
}

fn due(app: &AppHandle, name: &str) -> Option<std::path::PathBuf> {
    let path = app.path().app_local_data_dir().ok()?.join(name);
    let last = std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| s.parse().ok());
    available(last, chrono::Utc::now().timestamp()).then_some(path)
}

fn mark(path: &std::path::Path) {
    if let Err(error) = screenpipe_core::memories::external_sync::write_atomic_full(
        path,
        &chrono::Utc::now().timestamp().to_string(),
    ) {
        tracing::warn!("Could not save notification cooldown: {error}");
    }
}

pub(crate) fn start_sampling(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(60)).await;
        loop {
            sample(&app).await;
            tokio::time::sleep(HOUR).await;
        }
    });
}

async fn sample(app: &AppHandle) {
    let Some(a) = analytics(app) else { return };
    let Some(path) = due(app, "last-notification-capability") else {
        return;
    };
    let Ok(Some(settings)) = SettingsStore::get(app) else {
        return;
    };
    let cap = capability::read(app).await;
    if !crate::analytics::consent_enabled() || !a.enabled_for_events() {
        return;
    }
    let properties = json!({
        "os_permission": cap.permission,
        "banners_enabled": cap.banners,
        "focus_active": cap.focus,
        "ui_mode": mode(),
        "notifications_enabled": gate::load_guard(app).master_on,
        "reminders_enabled": prefs(&settings)["recordingPauseReminders"].as_bool().unwrap_or(true),
        "reminder_delivery": preference(&settings),
        "reminder_minutes": delay(&settings).as_secs()/60,
    });
    if a.send_event("notification_capability_checked", Some(properties))
        .await
        .is_ok()
    {
        mark(&path);
    }
}

#[derive(Debug)]
pub(crate) struct Attempt {
    id: uuid::Uuid,
    at: std::time::Instant,
    channel: &'static str,
}

pub(super) fn resumed(app: &AppHandle, state: &RecordingState) {
    let Some(attempt) = state
        .reminder_attempt
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
    else {
        return;
    };
    let elapsed = attempt.at.elapsed();
    if elapsed <= HOUR {
        if let Some(a) = analytics(app) {
            let properties = json!({
                "stage": "resumed",
                "detail": attempt.channel,
                "ui_mode": mode(),
                "within_5m": elapsed<=Duration::from_secs(300),
                "within_15m": elapsed<=Duration::from_secs(900),
                "within_60m": true,
            });
            a.send_event_nonblocking(KIND, Some(properties));
        }
    }
}

fn route(pref: &str, cap: Capability, home: bool) -> Result<&'static str, &'static str> {
    if pref == "tray" {
        return Err("passive");
    }
    if cap.focus == Some(true) {
        return Err("focus");
    }
    if pref == "floating" {
        return Ok("floating");
    }
    if cap.permission == "denied" {
        return Err("denied");
    }
    if pref == "system" {
        return Ok("system");
    }
    if cap.banners == Some(false) {
        return Err("banners_off");
    }
    if home {
        Ok("home")
    } else {
        Ok("floating")
    }
}

fn blocked(app: &AppHandle) -> bool {
    crate::search_only::is_active()
        || crate::search_only::capture_paused()
        || crate::process_exit::QUIT_REQUESTED.load(Ordering::SeqCst)
        || screenpipe_engine::sleep_monitor::screen_is_locked()
        || crate::storage_migration::is_running(app)
        || gate::suppressed_now(app, Some(KIND), None)
}

pub(super) fn schedule(app: AppHandle, id: uuid::Uuid) {
    tauri::async_runtime::spawn(async move {
        let Ok(Some(settings)) = SettingsStore::get(&app) else {
            return;
        };
        let state = app.state::<RecordingState>();
        if !wait_for_pause(&state.pause_reminder, id, delay(&settings)).await {
            return;
        }
        let cap = capability::read(&app).await;
        event(&app, "eligible", "manual_pause");
        if blocked(&app) {
            return event(&app, "suppressed", "guard");
        }
        let Ok(Some(settings)) = SettingsStore::get(&app) else {
            return;
        };
        if !enabled(&settings) || !recording_access_allowed(&app, &settings) {
            return event(&app, "suppressed", "settings_or_access");
        }
        let Some(target) = destination(&app, &settings) else {
            return event(&app, "suppressed", "no_controls");
        };
        let channel = match route(preference(&settings), cap, target == Surface::Home) {
            Ok(channel) => channel,
            Err(reason) => return event(&app, "suppressed", reason),
        };
        let Some(path) = due(&app, "last-recording-pause-reminder") else {
            return event(&app, "suppressed", "cooldown");
        };
        {
            let mut pending = state
                .pause_reminder
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            if state.capture_intended() || !claim_pause_reminder(&mut pending, id) {
                return;
            }
            *state
                .reminder_attempt
                .lock()
                .unwrap_or_else(|e| e.into_inner()) = Some(Attempt {
                id,
                at: std::time::Instant::now(),
                channel,
            });
        }
        event(&app, "attempt", channel);
        let result = match channel {
            "floating" => panel::open(&app).map(Some),
            "system" => app
                .notification()
                .builder()
                .title(ui_text("Recording is still paused"))
                .body(message(
                    &target,
                    &settings.start_recording_shortcut,
                    cfg!(target_os = "macos"),
                ))
                .show()
                .map(|_| None)
                .map_err(|e| e.to_string()),
            _ => deliver_home().await.map(|_| None),
        };
        match result {
            Err(error) => {
                tracing::warn!("Could not deliver recording pause reminder: {error}");
                event(&app, "error", channel);
                let mut attempt = state
                    .reminder_attempt
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                if attempt.as_ref().is_some_and(|a| a.id == id) {
                    *attempt = None;
                }
            }
            Ok(panel) => {
                mark(&path);
                if let Some(panel) = panel {
                    watch(&app, &state, id, panel).await;
                }
            }
        }
    });
}

async fn watch(app: &AppHandle, state: &RecordingState, id: uuid::Uuid, mut panel: panel::Panel) {
    let current = || {
        !state.capture_intended()
            && state
                .reminder_attempt
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .as_ref()
                .is_some_and(|a| a.id == id)
    };
    let timeout = tokio::time::sleep(Duration::from_secs(20));
    tokio::pin!(timeout);
    let action = loop {
        tokio::select! {
            action=&mut panel.action=>break action.ok(),
            _=&mut timeout=>break None,
            _=tokio::time::sleep(Duration::from_secs(1))=>{
                if !current() || mode()=="hidden" || screenpipe_engine::sleep_monitor::screen_is_locked(){break None;}
            }
        }
    };
    let _ = panel.window.destroy();
    if let Some(action) = action {
        event(app, "interaction", action);
        if action == "resume" && current() && !blocked(app) {
            if let Ok(Some(settings)) = SettingsStore::get(app) {
                if enabled(&settings)
                    && recording_access_allowed(app, &settings)
                    && destination(app, &settings).is_some()
                    && current()
                {
                    crate::tray::start_recording_native(app);
                }
            }
        }
    }
}

async fn deliver_home() -> Result<(), String> {
    let title = ui_text("Recording is still paused");
    let body = message(&Surface::Home, "", false);
    client::send_typed_with_actions_and_priority_confirmed(
        title,
        body,
        KIND,
        None,
        vec![serde_json::json!({
            "id": "open-recording-controls",
            "type": "deeplink",
            "label": ui_text("Recording controls"),
            "url": RECORDING_CONTROLS_URL,
            "primary": true,
        })],
        NotificationPriority::High,
    )
    .await
}

async fn wait_for_pause(
    pending: &std::sync::Mutex<Option<uuid::Uuid>>,
    id: uuid::Uuid,
    delay: Duration,
) -> bool {
    tokio::time::sleep(delay).await;
    *pending.lock().unwrap_or_else(|e| e.into_inner()) == Some(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn one_hour_delay_rechecks_the_original_pause() {
        let id = uuid::Uuid::new_v4();
        let pending = std::sync::Mutex::new(Some(id));
        let start = tokio::time::Instant::now();
        assert!(wait_for_pause(&pending, id, HOUR).await);
        assert_eq!(start.elapsed(), Duration::from_secs(3600));
        assert!(claim_pause_reminder(&mut pending.lock().unwrap(), id));
        assert!(!wait_for_pause(&pending, id, HOUR).await);
        let next = uuid::Uuid::new_v4();
        *pending.lock().unwrap() = Some(next);
        let (delivered, _) = tokio::join!(wait_for_pause(&pending, next, HOUR), async {
            tokio::time::sleep(Duration::from_secs(3599)).await;
            *pending.lock().unwrap() = None;
        });
        assert!(!delivered);
    }

    #[test]
    fn permission_focus_and_override() {
        let mut cap = Capability {
            permission: "denied",
            banners: Some(false),
            focus: None,
        };
        for home in [true, false] {
            assert_eq!(route("automatic", cap, home), Err("denied"));
            assert_eq!(route("system", cap, home), Err("denied"));
            assert_eq!(route("floating", cap, home), Ok("floating"));
            assert_eq!(route("tray", cap, home), Err("passive"));
        }
        cap.permission = "allowed";
        assert_eq!(route("automatic", cap, false), Err("banners_off"));
        cap.banners = None;
        assert_eq!(route("automatic", cap, false), Ok("floating"));
        assert_eq!(route("automatic", cap, true), Ok("home"));
        assert_eq!(route("system", cap, true), Ok("system"));
        cap.focus = Some(true);
        for pref in ["automatic", "system", "floating"] {
            assert_eq!(route(pref, cap, false), Err("focus"));
        }
    }

    #[tokio::test(start_paused = true)]
    async fn delay_is_bounded_and_invalid_preferences_fall_back() {
        let mut settings = SettingsStore::default();
        for (minutes, expected) in [
            (0, 60),
            (30, 30),
            (60, 60),
            (120, 120),
            (240, 240),
            (999, 60),
        ] {
            settings.extra.insert(
                "notificationPrefs".into(),
                json!({"recordingPauseMinutes":minutes,"recordingPauseDelivery":"unexpected"}),
            );
            assert_eq!(preference(&settings), "automatic");
            let id = uuid::Uuid::new_v4();
            let pending = std::sync::Mutex::new(Some(id));
            let start = tokio::time::Instant::now();
            assert!(wait_for_pause(&pending, id, delay(&settings)).await);
            assert_eq!(start.elapsed(), Duration::from_secs(expected * 60));
        }
    }

    #[test]
    fn simplified_guidance_matches_the_available_control() {
        for (tray, macos, expected) in [
            (true, false, "system tray"),
            (true, true, "menu bar"),
            (false, false, "Ctrl+Shift+R"),
        ] {
            let target = surface(true, true, true, tray, true).unwrap();
            let text = message(&target, "Ctrl+Shift+R", macos);
            assert!(text.contains(expected));
            println!("Simplified {target:?} | {text}");
        }
    }

    #[test]
    fn simplified_can_be_dormant_and_only_offers_reachable_controls() {
        assert_eq!(surface(true, true, true, true, true), Some(Surface::Tray));
        assert_eq!(
            surface(true, true, true, false, true),
            Some(Surface::Shortcut)
        );
        assert_eq!(surface(true, true, true, false, false), None);
        assert_eq!(surface(true, false, true, true, true), None);
        assert_eq!(surface(true, false, false, true, true), None);
        assert_eq!(
            surface(false, false, true, true, false),
            Some(Surface::Tray)
        );
        assert_eq!(surface(false, false, true, false, true), None);
        assert_eq!(
            surface(false, false, false, false, false),
            Some(Surface::Home)
        );
    }

    #[test]
    fn respects_existing_settings_and_disabled_capture() {
        let mut settings = SettingsStore::default();
        assert!(enabled(&settings));
        settings.extra.insert(
            "notificationPrefs".into(),
            serde_json::json!({"recordingPauseReminders":false}),
        );
        assert!(!enabled(&settings));
        settings.extra.clear();
        settings.recording.disable_vision = true;
        settings.recording.disable_audio = true;
        assert!(!enabled(&settings));
    }

    #[test]
    fn master_off_snooze_and_overnight_quiet_hours_silence_this_kind() {
        let mut guard = gate::NotificationGuard::default();
        let silent = |guard: &gate::NotificationGuard, minute| {
            gate::suppressed(guard, Some(KIND), None, 100, minute)
        };
        assert!(silent(&guard, 720));
        guard.master_on = true;
        guard.snooze_until_ms = Some(101);
        assert!(silent(&guard, 720));
        guard.snooze_until_ms = Some(100);
        guard.quiet = Some(gate::QuietHours {
            start_min: 1320,
            end_min: 480,
        });
        assert!(silent(&guard, 1320));
        assert!(silent(&guard, 479));
        assert!(!silent(&guard, 480));
    }

    #[test]
    fn daily_limit_covers_multiple_pauses_and_clock_rollback() {
        assert!(available(None, 0));
        assert!(!available(Some(100), 99));
        assert!(!available(Some(100), 86499));
        assert!(available(Some(100), 86500));
    }
}
