// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use crate::window::GatedWindowPlacement;
use tauri::{Emitter, Manager};

const LABEL: &str = "starred-sessions";
const WIDTH: f64 = 308.0;
const HEIGHT: f64 = 128.0;

/// Place below the trigger, or above it at the bottom edge, in one coordinate space.
fn attached_origin(anchor: (f64, f64, f64, f64), screen: (f64, f64, f64, f64)) -> (f64, f64) {
    let (x, y, w, h) = anchor;
    let (sx, sy, sw, sh) = screen;
    let left = (x + w / 2.0 - WIDTH / 2.0).clamp(sx, (sx + sw - WIDTH).max(sx));
    let below = y + h + 6.0;
    let top = if below + HEIGHT <= sy + sh {
        below
    } else {
        y - HEIGHT - 6.0
    };
    (left, top.clamp(sy, (sy + sh - HEIGHT).max(sy)))
}

#[cfg(target_os = "macos")]
fn position(app: &tauri::AppHandle, window: &tauri::WebviewWindow) -> Result<(), String> {
    use objc::{msg_send, sel, sel_impl};
    use tauri_nspanel::cocoa::{
        appkit::{NSEvent, NSScreen},
        base::{id, nil},
        foundation::{NSArray, NSPoint, NSRect},
    };
    // Keep AppKit points throughout, including displays above/left of the primary.
    unsafe {
        let anchor = crate::native_shortcut_reminder::get_frame();
        let mouse = NSEvent::mouseLocation(nil);
        let point = anchor
            .map(|(x, y, w, h)| NSPoint::new(x + w / 2.0, y + h / 2.0))
            .unwrap_or(mouse);
        let screens = NSScreen::screens(nil);
        for i in 0..NSArray::count(screens) {
            let screen: id = NSArray::objectAtIndex(screens, i);
            let frame = NSScreen::frame(screen);
            if point.x < frame.origin.x
                || point.x >= frame.origin.x + frame.size.width
                || point.y < frame.origin.y
                || point.y >= frame.origin.y + frame.size.height
            {
                continue;
            }
            let visible = NSScreen::visibleFrame(screen);
            // Flip y for the shared top-down placement calculation, then back.
            let (x, y, w, h) = anchor.unwrap_or((
                visible.origin.x + visible.size.width / 2.0 - 11.0,
                visible.origin.y + visible.size.height - 28.0,
                22.0,
                16.0,
            ));
            let (left, top) = attached_origin(
                (x, -y - h, w, h),
                (
                    visible.origin.x,
                    -visible.origin.y - visible.size.height,
                    visible.size.width,
                    visible.size.height,
                ),
            );
            let native = window.ns_window().map_err(|e| e.to_string())? as id;
            let _: () = msg_send![native, setFrameOrigin: NSPoint::new(left,-top-HEIGHT)];
            return Ok(());
        }
    }
    let _ = app;
    Err("No display available for session controls".into())
}

/// Native Windows rectangles and Tauri monitor origins are physical pixels.
/// Convert the whole coordinate space together so negative origins and mixed
/// display scales do not move the picker onto the primary display.
#[cfg(any(not(target_os = "macos"), test))]
fn physical_origin(
    anchor: (f64, f64, f64, f64),
    work_area: (f64, f64, f64, f64),
    scale: f64,
) -> (i32, i32) {
    let logical = |(x, y, w, h)| (x / scale, y / scale, w / scale, h / scale);
    let (x, y) = attached_origin(logical(anchor), logical(work_area));
    ((x * scale).round() as i32, (y * scale).round() as i32)
}

#[cfg(not(target_os = "macos"))]
fn position(app: &tauri::AppHandle, window: &tauri::WebviewWindow) -> Result<(), String> {
    let overlay = app
        .get_webview_window("shortcut-reminder")
        .filter(|w| w.is_visible().unwrap_or(false));
    let web_anchor = overlay
        .as_ref()
        .and_then(|w| Some((w.outer_position().ok()?, w.outer_size().ok()?)))
        .map(|(p, s)| (p.x as f64, p.y as f64, s.width as f64, s.height as f64));
    #[cfg(target_os = "windows")]
    let anchor = crate::native_shortcut_reminder::is_reminder_visible()
        .then(crate::native_shortcut_reminder::get_frame)
        .flatten()
        .or(web_anchor);
    #[cfg(not(target_os = "windows"))]
    let anchor = web_anchor;

    let monitor = anchor
        .and_then(|(x, y, w, h)| {
            app.monitor_from_point(x + w / 2.0, y + h / 2.0)
                .ok()
                .flatten()
        })
        .or_else(|| {
            app.cursor_position()
                .ok()
                .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        })
        .or_else(|| app.primary_monitor().ok().flatten())
        .ok_or("No display available")?;
    let scale = monitor.scale_factor();
    let work = monitor.work_area();
    let screen = (
        work.position.x as f64,
        work.position.y as f64,
        work.size.width as f64,
        work.size.height as f64,
    );
    let anchor = anchor.unwrap_or((screen.0 + screen.2 / 2.0, screen.1, 0.0, 12.0 * scale));
    let (x, y) = physical_origin(anchor, screen, scale);
    window
        .set_position(tauri::PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;
    // Moving to another display can change DPI. Resolve logical dimensions
    // only after moving, including when reusing a window on a different display.
    window
        .set_size(tauri::LogicalSize::new(WIDTH, HEIGHT))
        .map_err(|e| e.to_string())
}

pub(crate) fn hide(app: &tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LABEL) {
        #[cfg(target_os = "macos")]
        {
            use tauri_nspanel::ManagerExt;
            if let Ok(panel) = app.get_webview_panel(LABEL) {
                panel.order_out(None);
            }
        }
        window.hide().map_err(|e| e.to_string())?;
        let _ = window.emit("starred-sessions-visibility", false);
    }
    Ok(())
}

// Serialize shortcut/button presses through the persisted store. Window
// visibility is independent: dismissing controls must never end a session.
static TOGGLE_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
const DB_ENRICH_TIMEOUT: std::time::Duration = std::time::Duration::from_millis(50);

#[derive(Clone, Debug, Default, serde::Serialize, serde::Deserialize, specta::Type)]
pub struct ListStarredSessionsQuery {
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub id: Option<String>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize, specta::Type)]
pub struct StarredSessionItem {
    pub id: String,
    pub start: String,
    pub end: String,
    pub hd_requested: bool,
    pub revision: i64,
    pub has_audio: bool,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, specta::Type)]
pub struct SaveStarredSessionInput {
    pub id: String,
    pub start: String,
    pub end: String,
    #[serde(default)]
    pub hd_requested: bool,
    #[serde(default)]
    pub revision: i64,
}

fn toggle_body(
    rows: &[serde_json::Value],
    now: chrono::DateTime<chrono::Utc>,
) -> serde_json::Value {
    let active = rows.iter().find(|row| {
        let start = row["start"]
            .as_str()
            .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok());
        let end = row["end"]
            .as_str()
            .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok());
        matches!((start, end), (Some(start), Some(end)) if start <= now && end > now)
    });
    if let Some(active) = active {
        let mut row = active.clone();
        let start = chrono::DateTime::parse_from_rfc3339(row["start"].as_str().unwrap()).unwrap();
        row["end"] = serde_json::json!(
            now.max(start.with_timezone(&chrono::Utc) + chrono::Duration::milliseconds(1))
        );
        row
    } else {
        serde_json::json!({
            "id": uuid::Uuid::new_v4().to_string(), "start": now,
            "end": now + chrono::Duration::minutes(60), "hd_requested": false, "revision": 0
        })
    }
}

struct AppStarredContext {
    store: std::sync::Arc<screenpipe_core::starred_intervals::StarredIntervalStore>,
    db: Option<std::sync::Arc<screenpipe_db::DatabaseManager>>,
    high_fps_controller:
        Option<std::sync::Arc<screenpipe_engine::high_fps_controller::HighFpsController>>,
    cutoff: Option<chrono::DateTime<chrono::Utc>>,
    search_only: bool,
}

async fn resolve_context(
    app: &tauri::AppHandle,
    now: chrono::DateTime<chrono::Utc>,
) -> Result<AppStarredContext, String> {
    let mut data_dir = None;
    let mut db = None;
    let mut high_fps_controller = None;
    let mut cutoff = None;

    if let Some(state) = app.try_state::<crate::recording::RecordingState>() {
        cutoff = state.history_access.cutoff(now);
        let guard = state.server.lock().await;
        if let Some(ref core) = *guard {
            data_dir = Some(core.data_dir.clone());
            db = Some(core.db.clone());
            high_fps_controller = Some(core.high_fps_controller.clone());
        }
    }
    let data_dir = match data_dir {
        Some(dir) => dir,
        None => crate::recording::build_config(app)?.data_dir,
    };
    let store = screenpipe_core::starred_intervals::StarredIntervalStore::open_async(data_dir)
        .await
        .map_err(|e| e.to_string())?;
    let search_only =
        crate::search_only::is_active() || screenpipe_core::background_work::is_suspended();
    Ok(AppStarredContext {
        store,
        db,
        high_fps_controller,
        cutoff,
        search_only,
    })
}

async fn maybe_import_from_db(
    store: &std::sync::Arc<screenpipe_core::starred_intervals::StarredIntervalStore>,
    db: &Option<std::sync::Arc<screenpipe_db::DatabaseManager>>,
) {
    if let Some(db) = db {
        let _ = tokio::time::timeout(DB_ENRICH_TIMEOUT, async {
            if let Ok(rows) = db.all_starred_sessions_raw().await {
                let _ = store.import_from_db_async(rows).await;
            }
        })
        .await;
    }
}

async fn enrich_has_audio(
    db: &Option<std::sync::Arc<screenpipe_db::DatabaseManager>>,
    sessions: &[screenpipe_core::starred_intervals::StoredStarredSession],
) -> Vec<bool> {
    let Some(db) = db else {
        return vec![false; sessions.len()];
    };
    if sessions.is_empty() {
        return Vec::new();
    }
    let ranges: Vec<(String, String)> = sessions
        .iter()
        .map(|s| (s.start.clone(), s.end.clone()))
        .collect();
    match tokio::time::timeout(DB_ENRICH_TIMEOUT, db.starred_intervals_have_audio(&ranges)).await {
        Ok(Ok(flags)) if flags.len() == sessions.len() => flags,
        _ => vec![false; sessions.len()],
    }
}

pub(crate) async fn list_with_store(
    store: &std::sync::Arc<screenpipe_core::starred_intervals::StarredIntervalStore>,
    db: Option<std::sync::Arc<screenpipe_db::DatabaseManager>>,
    cutoff: Option<chrono::DateTime<chrono::Utc>>,
    query: ListStarredSessionsQuery,
    now: chrono::DateTime<chrono::Utc>,
) -> Result<Vec<StarredSessionItem>, String> {
    let parse_dt = |value: &str, label: &str| {
        chrono::DateTime::parse_from_rfc3339(value)
            .map(|dt| dt.with_timezone(&chrono::Utc))
            .map_err(|_| format!("invalid {label}"))
    };
    let lower = match query.start_time.as_deref() {
        Some(raw) => parse_dt(raw, "start_time")?,
        None => chrono::DateTime::<chrono::Utc>::UNIX_EPOCH,
    };
    let start = cutoff.map_or(lower, |c| lower.max(c));
    let end = match query.end_time.as_deref() {
        Some(raw) => parse_dt(raw, "end_time")?,
        None => now + chrono::Duration::days(1),
    };
    if start >= end {
        return Err("start_time must precede end_time".into());
    }

    maybe_import_from_db(store, &db).await;
    let stamp = screenpipe_core::starred_intervals::stamp;
    let cutoff_s = cutoff.map(stamp);
    let stored = if let Some(id) = query.id {
        store
            .get(&id, cutoff_s.as_deref())
            .into_iter()
            .collect::<Vec<_>>()
    } else {
        store.list(
            &stamp(start),
            &stamp(end),
            query.limit.unwrap_or(20).clamp(1, 100),
            query.offset.unwrap_or(0),
            cutoff_s.as_deref(),
        )
    };
    let audio = enrich_has_audio(&db, &stored).await;
    Ok(stored
        .into_iter()
        .zip(audio)
        .map(|(s, has_audio)| StarredSessionItem {
            id: s.id,
            start: s.start,
            end: s.end,
            hd_requested: s.hd_requested,
            revision: s.revision,
            has_audio,
        })
        .collect())
}

pub(crate) async fn save_with_store(
    store: &std::sync::Arc<screenpipe_core::starred_intervals::StarredIntervalStore>,
    db: Option<std::sync::Arc<screenpipe_db::DatabaseManager>>,
    high_fps_controller: Option<
        std::sync::Arc<screenpipe_engine::high_fps_controller::HighFpsController>,
    >,
    cutoff: Option<chrono::DateTime<chrono::Utc>>,
    search_only: bool,
    input: SaveStarredSessionInput,
    now: chrono::DateTime<chrono::Utc>,
) -> Result<StarredSessionItem, String> {
    if search_only {
        return Err(
            "Screenpipe was quit and is serving saved history. Open Screenpipe to use this feature."
                .into(),
        );
    }
    let start = chrono::DateTime::parse_from_rfc3339(&input.start)
        .map(|dt| dt.with_timezone(&chrono::Utc))
        .map_err(|_| "invalid session start time".to_string())?;
    let end = chrono::DateTime::parse_from_rfc3339(&input.end)
        .map(|dt| dt.with_timezone(&chrono::Utc))
        .map_err(|_| "invalid session end time".to_string())?;

    if input.revision > 0 && !store.has_session(&input.id) {
        maybe_import_from_db(store, &db).await;
    }

    let outcome = store
        .save_async(
            screenpipe_core::starred_intervals::SaveStarredRequest {
                id: input.id.clone(),
                start,
                end,
                hd_requested: input.hd_requested,
                revision: input.revision,
            },
            now,
            cutoff,
            high_fps_controller.is_some(),
        )
        .await
        .map_err(|e| e.message().to_string())?;

    if outcome.changed {
        if let Some(controller) = &high_fps_controller {
            let remaining = (end - now).to_std().unwrap_or(std::time::Duration::ZERO);
            controller.set_starred_session(
                &input.id,
                if input.hd_requested {
                    remaining
                } else {
                    std::time::Duration::ZERO
                },
            );
        }
    }

    if let Some(ref db_ref) = db {
        let db_clone = db_ref.clone();
        let session = outcome.session.clone();
        let (tx, rx) = tokio::sync::oneshot::channel();
        tauri::async_runtime::spawn(async move {
            if let Err(error) = db_clone
                .sync_starred_session(
                    &session.id,
                    &session.start,
                    &session.end,
                    session.hd_requested,
                    session.revision,
                )
                .await
            {
                tracing::warn!(%error, id = %session.id, "independent starred session SQLite sync failed");
            }
            let _ = tx.send(());
        });
        let _ = tokio::time::timeout(DB_ENRICH_TIMEOUT, rx).await;
    }

    let has_audio = enrich_has_audio(&db, std::slice::from_ref(&outcome.session))
        .await
        .into_iter()
        .next()
        .unwrap_or(false);

    Ok(StarredSessionItem {
        id: outcome.session.id,
        start: outcome.session.start,
        end: outcome.session.end,
        hd_requested: outcome.session.hd_requested,
        revision: outcome.session.revision,
        has_audio,
    })
}

fn broadcast_starred_state(
    app: &tauri::AppHandle,
    store: &screenpipe_core::starred_intervals::StarredIntervalStore,
    now: chrono::DateTime<chrono::Utc>,
) {
    crate::native_shortcut_reminder::set_starred_until(store.active_until_ms(now));
    let _ = app.emit("starred-sessions-changed", ());
}

async fn toggle_saved_session(app: &tauri::AppHandle) -> Result<(), String> {
    let _guard = TOGGLE_LOCK.lock().await;
    let now = chrono::Utc::now();
    let ctx = resolve_context(app, now).await?;
    let current = list_with_store(
        &ctx.store,
        ctx.db.clone(),
        ctx.cutoff,
        ListStarredSessionsQuery {
            start_time: Some(now.to_rfc3339()),
            end_time: Some((now + chrono::Duration::milliseconds(1)).to_rfc3339()),
            id: None,
            limit: Some(20),
            offset: Some(0),
        },
        now,
    )
    .await?;
    let rows: Vec<serde_json::Value> = current
        .iter()
        .filter_map(|item| serde_json::to_value(item).ok())
        .collect();
    let body = toggle_body(&rows, now);
    let input: SaveStarredSessionInput = serde_json::from_value(body).map_err(|e| e.to_string())?;
    save_with_store(
        &ctx.store,
        ctx.db,
        ctx.high_fps_controller,
        ctx.cutoff,
        ctx.search_only,
        input,
        now,
    )
    .await?;
    broadcast_starred_state(app, &ctx.store, now);
    Ok(())
}

pub(crate) async fn star_for_minutes(
    app: &tauri::AppHandle,
    minutes: u32,
    hd: bool,
) -> Result<(), String> {
    let _guard = TOGGLE_LOCK.lock().await;
    let now = chrono::Utc::now();
    let ctx = resolve_context(app, now).await?;
    let input = if minutes == 0 {
        let current = list_with_store(
            &ctx.store,
            ctx.db.clone(),
            ctx.cutoff,
            ListStarredSessionsQuery {
                start_time: Some(now.to_rfc3339()),
                end_time: Some((now + chrono::Duration::milliseconds(1)).to_rfc3339()),
                id: None,
                limit: Some(20),
                offset: Some(0),
            },
            now,
        )
        .await?;
        let active = current
            .into_iter()
            .find(|item| {
                let start = chrono::DateTime::parse_from_rfc3339(&item.start).ok();
                let end = chrono::DateTime::parse_from_rfc3339(&item.end).ok();
                matches!((start, end), (Some(s), Some(e)) if s <= now && e > now)
            })
            .ok_or_else(|| "No active starred session".to_string())?;
        let start_dt = chrono::DateTime::parse_from_rfc3339(&active.start)
            .map_err(|e| e.to_string())?
            .with_timezone(&chrono::Utc);
        let ended = now.max(start_dt + chrono::Duration::milliseconds(1));
        SaveStarredSessionInput {
            id: active.id,
            start: active.start,
            end: ended.to_rfc3339(),
            hd_requested: active.hd_requested,
            revision: active.revision,
        }
    } else {
        SaveStarredSessionInput {
            id: uuid::Uuid::new_v4().to_string(),
            start: now.to_rfc3339(),
            end: (now + chrono::Duration::minutes(minutes as i64)).to_rfc3339(),
            hd_requested: hd,
            revision: 0,
        }
    };
    save_with_store(
        &ctx.store,
        ctx.db,
        ctx.high_fps_controller,
        ctx.cutoff,
        ctx.search_only,
        input,
        now,
    )
    .await
    .map_err(|_| {
        "Could not save the session. Open session controls to check its current state.".to_string()
    })?;
    broadcast_starred_state(app, &ctx.store, now);
    Ok(())
}

/// Both the global shortcut and overlay button start/stop the saved session.
/// Persistence stays off the UI thread and writes directly to the durable store
/// + raw capture ledger without requiring SQLite or the local HTTP server.
pub(crate) fn toggle(app: &tauri::AppHandle) -> Result<(), String> {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = toggle_saved_session(&app).await {
            tracing::warn!("could not toggle starred session: {error}");
            crate::notifications::client::send(
                "Could not update starred session",
                "Try again. Your saved sessions have not been removed.",
            );
            return;
        }
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Err(error) = show(&handle) {
                tracing::warn!("could not show starred session controls: {error}");
            }
        });
    });
    Ok(())
}

fn show(app: &tauri::AppHandle) -> Result<(), String> {
    let window = match app.get_webview_window(LABEL) {
        Some(window) => window,
        None => {
            let window = tauri::WebviewWindowBuilder::new(
                app,
                LABEL,
                tauri::WebviewUrl::App("starred-sessions".into()),
            )
            .title("Starred work sessions")
            .inner_size(WIDTH, HEIGHT)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .skip_taskbar(true)
            .always_on_top_gated(true)
            .visible_on_all_workspaces_gated(true)
            .focused_gated(false)
            .visible(false)
            .build()
            .map(crate::window::finalize_webview_window)
            .map_err(|e| e.to_string())?;
            let handle = app.clone();
            window.on_window_event(move |event| {
                if matches!(event, tauri::WindowEvent::Focused(false)) {
                    let _ = hide(&handle);
                }
            });
            window
        }
    };
    // Reset a previously expanded panel before placing the compact controls.
    window
        .set_size(tauri::LogicalSize::new(WIDTH, HEIGHT))
        .map_err(|e| e.to_string())?;
    // Wayland compositors may refuse absolute placement. The controls must
    // still open; the compositor chooses their position in that case.
    #[cfg(target_os = "linux")]
    if let Err(error) = position(app, &window) {
        tracing::warn!("starred session placement unavailable: {error}");
    }
    #[cfg(not(target_os = "linux"))]
    position(app, &window)?;
    #[cfg(target_os = "macos")]
    {
        use crate::window::GatedPanelPlacement;
        use objc::{msg_send, sel, sel_impl};
        use tauri_nspanel::{
            cocoa::appkit::NSWindowCollectionBehavior as Behavior, ManagerExt, WebviewWindowExt,
        };
        let panel = match app.get_webview_panel(LABEL) {
            Ok(panel) => panel,
            Err(_) => window.to_panel().map_err(|e| e.to_string())?,
        };
        panel.set_style_mask(128); // NSNonactivatingPanelMask: no app/Space activation.
        panel.set_level_gated(1002);
        panel.set_hides_on_deactivate(false);
        panel.set_collection_behaviour_gated(
            Behavior::NSWindowCollectionBehaviorCanJoinAllSpaces
                | Behavior::NSWindowCollectionBehaviorFullScreenAuxiliary
                | Behavior::NSWindowCollectionBehaviorIgnoresCycle,
        );
        let sharing: u64 = if crate::window::native_overlay_is_capturable(app) {
            1
        } else {
            0
        };
        unsafe {
            let _: () = msg_send![&*panel,setSharingType: sharing];
        }
        window.show().map_err(|e| e.to_string())?;
        panel.order_front_regardless();
        // Passive confirmation must not take keyboard focus from the current app.
    }
    #[cfg(not(target_os = "macos"))]
    {
        window.show().map_err(|e| e.to_string())?;
    }
    let _ = window.emit("starred-sessions-visibility", true);
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn list_starred_sessions(
    app_handle: tauri::AppHandle,
    query: Option<ListStarredSessionsQuery>,
) -> Result<Vec<StarredSessionItem>, String> {
    let now = chrono::Utc::now();
    let ctx = resolve_context(&app_handle, now).await?;
    list_with_store(
        &ctx.store,
        ctx.db,
        ctx.cutoff,
        query.unwrap_or_default(),
        now,
    )
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn save_starred_session(
    app_handle: tauri::AppHandle,
    session: SaveStarredSessionInput,
) -> Result<StarredSessionItem, String> {
    let _guard = TOGGLE_LOCK.lock().await;
    let now = chrono::Utc::now();
    let ctx = resolve_context(&app_handle, now).await?;
    let saved = save_with_store(
        &ctx.store,
        ctx.db,
        ctx.high_fps_controller,
        ctx.cutoff,
        ctx.search_only,
        session,
        now,
    )
    .await?;
    broadcast_starred_state(&app_handle, &ctx.store, now);
    Ok(saved)
}

#[tauri::command]
#[specta::specta]
pub async fn toggle_starred_sessions(app_handle: tauri::AppHandle) -> Result<(), String> {
    let (send, recv) = tokio::sync::oneshot::channel();
    let app = app_handle.clone();
    app_handle
        .run_on_main_thread(move || {
            let _ = send.send(toggle(&app));
        })
        .map_err(|e| e.to_string())?;
    recv.await.map_err(|e| e.to_string())?
}

#[tauri::command]
#[specta::specta]
pub async fn hide_starred_sessions(app_handle: tauri::AppHandle) -> Result<(), String> {
    let (send, recv) = tokio::sync::oneshot::channel();
    let app = app_handle.clone();
    app_handle
        .run_on_main_thread(move || {
            let _ = send.send(hide(&app));
        })
        .map_err(|e| e.to_string())?;
    recv.await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shortcut_starts_for_an_hour_and_second_press_ends_the_same_session() {
        let now = chrono::DateTime::parse_from_rfc3339("2026-10-07T17:00:00Z")
            .unwrap()
            .with_timezone(&chrono::Utc);
        let mut first = toggle_body(&[], now);
        assert_eq!(first["revision"], 0);
        assert_eq!(first["hd_requested"], false);
        assert_eq!(
            chrono::DateTime::parse_from_rfc3339(first["end"].as_str().unwrap()).unwrap(),
            now + chrono::Duration::minutes(60)
        );
        first["revision"] = serde_json::json!(1);
        let stopped = toggle_body(&[first.clone()], now + chrono::Duration::minutes(1));
        assert_eq!(stopped["id"], first["id"]);
        assert_eq!(stopped["revision"], 1);
        assert_eq!(
            chrono::DateTime::parse_from_rfc3339(stopped["end"].as_str().unwrap()).unwrap(),
            now + chrono::Duration::minutes(1)
        );
        let next = toggle_body(&[stopped], now + chrono::Duration::minutes(2));
        assert_ne!(next["id"], first["id"]);
        let immediate = toggle_body(&[first], now);
        assert_eq!(
            chrono::DateTime::parse_from_rfc3339(immediate["end"].as_str().unwrap()).unwrap(),
            now + chrono::Duration::milliseconds(1)
        );
    }

    #[test]
    fn starred_panel_hugs_trigger_and_stays_on_its_display() {
        assert_eq!(
            attached_origin((700.0, 12.0, 22.0, 16.0), (0.0, 0.0, 1440.0, 900.0)),
            (557.0, 34.0)
        );
        assert_eq!(
            attached_origin((1400.0, 850.0, 22.0, 16.0), (0.0, 0.0, 1440.0, 900.0)),
            (1132.0, 716.0)
        );
        assert_eq!(
            attached_origin(
                (-1440.0, -880.0, 22.0, 16.0),
                (-1440.0, -900.0, 1440.0, 900.0)
            ),
            (-1440.0, -858.0)
        );
    }
    #[test]
    fn starred_panel_uses_physical_work_area_at_mixed_dpi() {
        // A 150% display to the left, with a taskbar reserving its bottom 60px.
        assert_eq!(
            physical_origin(
                (-1500.0, 1500.0, 300.0, 30.0),
                (-2560.0, 0.0, 2560.0, 1540.0),
                1.5
            ),
            (-1581, 1299),
        );
        // A 200% display above the primary, with reserved space on the left.
        assert_eq!(
            physical_origin(
                (0.0, -1550.0, 44.0, 32.0),
                (80.0, -1600.0, 2480.0, 1600.0),
                2.0
            ),
            (80, -1506),
        );
        // Right edge at 125%: the entire 385px picker stays inside the work area.
        assert_eq!(
            physical_origin(
                (3730.0, 20.0, 28.0, 20.0),
                (1920.0, 0.0, 1840.0, 1000.0),
                1.25
            ),
            (3375, 48),
        );
    }
}
