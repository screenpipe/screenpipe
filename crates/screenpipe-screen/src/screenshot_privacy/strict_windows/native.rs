// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use super::super::windows::{enumerate_hwnds, wide_text};
use super::*;
use crate::{capture_screenshot_by_window::ExclusionSources, wgc_capture::PersistentCapture};
use anyhow::Context;
use screenpipe_a11y::incognito::create_detector;
use std::{collections::HashMap, time::Duration};

use windows::Win32::{
    Foundation::{GetLastError, SetLastError, COLORREF, ERROR_SUCCESS, HWND, RECT},
    Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS},
    UI::WindowsAndMessaging::{
        GetClassNameW, GetLayeredWindowAttributes, GetShellWindow, GetWindowLongW,
        GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        GWL_EXSTYLE, LAYERED_WINDOW_ATTRIBUTES_FLAGS, LWA_ALPHA, LWA_COLORKEY, WS_EX_LAYERED,
        WS_EX_NOREDIRECTIONBITMAP,
    },
};
use xcap::Window;

pub(in crate::screenshot_privacy) fn requires_isolated_include_capture(
    filters: &WindowFilters,
) -> Result<bool> {
    if !filters.has_included_windows() {
        return Ok(false);
    }
    let metadata = policy_metadata()?;
    for hwnd in enumerate_hwnds()? {
        if !unsafe { IsWindowVisible(hwnd) }.as_bool() || unsafe { IsIconic(hwnd) }.as_bool() {
            continue;
        }
        let id = hwnd.0 as usize as u32;
        let Some(meta) = metadata.get(&id) else {
            continue;
        };
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        if pid != meta.pid || !filters.is_valid(&meta.app_name, &meta.title) {
            continue;
        }
        unsafe { SetLastError(ERROR_SUCCESS) };
        let style = unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32;
        if style == 0 && unsafe { GetLastError() } != ERROR_SUCCESS {
            bail!("unable to read included window style");
        }
        if style & WS_EX_NOREDIRECTIONBITMAP.0 != 0 {
            return Ok(true);
        }
    }
    Ok(false)
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct PolicyMetadata {
    pid: u32,
    app_name: String,
    title: String,
}
fn surface_opacity(hwnd: HWND) -> Result<SurfaceOpacity> {
    unsafe { SetLastError(ERROR_SUCCESS) };
    let style = unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32;
    if style == 0 && unsafe { GetLastError() } != ERROR_SUCCESS {
        bail!("unable to read native window style");
    }
    if style & WS_EX_LAYERED.0 == 0 {
        return Ok(SurfaceOpacity::Ordinary);
    }
    let mut alpha = 255;
    let mut key = COLORREF(0);
    let mut flags = LAYERED_WINDOW_ATTRIBUTES_FLAGS(0);
    if unsafe {
        GetLayeredWindowAttributes(hwnd, Some(&mut key), Some(&mut alpha), Some(&mut flags))
    }
    .is_err()
    {
        return Ok(SurfaceOpacity::PerPixel);
    }
    let color_key = (flags.0 & LWA_COLORKEY.0 != 0).then_some([
        key.0 as u8,
        (key.0 >> 8) as u8,
        (key.0 >> 16) as u8,
    ]);
    Ok(SurfaceOpacity::Constant {
        alpha: if flags.0 & LWA_ALPHA.0 != 0 {
            alpha
        } else {
            255
        },
        color_key,
    })
}
fn policy_metadata() -> Result<HashMap<u32, PolicyMetadata>> {
    let mut result = HashMap::new();
    for window in Window::all().context("enumerate policy windows")? {
        let Ok(id) = window.id() else { continue };
        let value = (|| {
            Ok::<_, anyhow::Error>(PolicyMetadata {
                pid: window.pid().context("window pid")?,
                app_name: window.app_name().context("window app name")?,
                title: window.title().context("window title")?,
            })
        })();
        if let Ok(value) = value {
            if value.pid != 0 && !value.app_name.trim().is_empty() {
                result.insert(id, value);
            }
        }
    }
    Ok(result)
}

// Do not use the PID-only address-bar detector. Multiple windows can
// share a process, and editable text can differ from the committed page.
fn committed_url(hwnd: HWND, pid: u32, app: &str) -> Option<String> {
    use uiautomation::{
        controls::ControlType,
        types::{TreeScope, UIProperty},
        variants::Variant,
        UIAutomation,
    };
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            unsafe { CoUninitialize() };
        }
    }
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }
        .ok()
        .ok()?;
    let _apartment = Apartment;
    let automation = UIAutomation::new_direct().ok()?;
    let root = automation
        .element_from_handle((hwnd.0 as isize).into())
        .ok()?;
    if root.get_process_id().ok()? as u32 != pid {
        return None;
    }
    let condition = automation
        .create_property_condition(
            UIProperty::ControlType,
            Variant::from(ControlType::Document as i32),
            None,
        )
        .ok()?;
    let name = app.to_ascii_lowercase();
    let mozilla = name.contains("firefox") || name.contains("zen");
    let mut current = None;
    for doc in root.find_all(TreeScope::Descendants, &condition).ok()? {
        if doc.is_offscreen().ok()? {
            continue;
        }
        if !mozilla && doc.get_automation_id().ok()? != "RootWebArea" {
            continue;
        }
        if current.is_some() {
            return None;
        }
        current = Some(
            doc.get_property_value(UIProperty::ValueValue)
                .ok()?
                .get_string()
                .ok()?,
        );
    }
    current
}

fn snapshot(
    monitor: &MonitorData,
    filters: &WindowFilters,
    sources: ExclusionSources,
    excluded_ids: &[u32],
) -> Result<Vec<NativeWindow>> {
    let metadata = policy_metadata()?;
    let detector = sources
        .ignore_incognito_windows
        .then(|| create_detector(sources.enhanced_incognito_detection));
    let shell = unsafe { GetShellWindow() };
    let mut shell_pid = 0;
    unsafe { GetWindowThreadProcessId(shell, Some(&mut shell_pid)) };
    let mut result = Vec::new();
    // EnumWindows is top-to-bottom. Snapshot order is security-relevant.
    for hwnd in enumerate_hwnds()? {
        if !unsafe { IsWindowVisible(hwnd) }.as_bool() || unsafe { IsIconic(hwnd) }.as_bool() {
            continue;
        }
        let mut cloaked = 0u32;
        unsafe {
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                &mut cloaked as *mut u32 as *mut _,
                std::mem::size_of::<u32>() as u32,
            )
        }
        .context("DwmGetWindowAttribute(DWMWA_CLOAKED)")?;
        if cloaked != 0 {
            continue;
        }
        let mut rect = RECT::default();
        if unsafe {
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                &mut rect as *mut RECT as *mut _,
                std::mem::size_of::<RECT>() as u32,
            )
        }
        .is_err()
        {
            // An uncertain visible surface must never be reconstructed from guessed
            // geometry. Withhold the complete frame instead.
            bail!(
                "unable to resolve DWM frame bounds for window {}",
                hwnd.0 as usize
            );
        }
        let width = rect.right.saturating_sub(rect.left) as u32;
        let height = rect.bottom.saturating_sub(rect.top) as u32;
        if width == 0 || height == 0 {
            continue;
        }
        if !overlaps_monitor(
            &NativeWindow {
                id: 0,
                pid: 0,
                class_name: String::new(),
                title: String::new(),
                x: rect.left,
                y: rect.top,
                width,
                height,
                verified_url: None,
                policy: SurfacePolicy::Unknown,
                opacity: SurfaceOpacity::Ordinary,
            },
            monitor,
        ) {
            continue;
        }
        if width > 32768 || height > 32768 {
            bail!("oversized visible window intersects monitor");
        }
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        let class_name = wide_text(|buffer| unsafe { GetClassNameW(hwnd, buffer) }, 256)?;
        if class_name.is_empty() {
            bail!("native window class is unavailable");
        }
        unsafe { SetLastError(ERROR_SUCCESS) };
        let title_length = unsafe { GetWindowTextLengthW(hwnd) };
        if title_length == 0 && unsafe { GetLastError() } != ERROR_SUCCESS {
            bail!("native window title length is unavailable");
        }
        let title_capacity = title_length.max(0) as usize + 1;
        let title = wide_text(
            |buffer| unsafe { GetWindowTextW(hwnd, buffer) },
            title_capacity,
        )?;
        let opacity = surface_opacity(hwnd)?;
        let id = hwnd.0 as usize as u32;
        // Shell-owned switchers and previews can contain live pixels copied from a
        // different source window. Their own PID/title is not authoritative for a
        // tile, so never trust them as ordinary Explorer/XAML surfaces.
        let unverified_preview = matches!(
            class_name.as_str(),
            "TaskListThumbnailWnd"
                | "MultitaskingViewFrame"
                | "XamlExplorerHostIslandWindow"
                | "ForegroundStaging"
                | "Shell_DimLayer"
        ) || class_name.contains("Thumbnail");
        let desktop_surface =
            pid != 0 && pid == shell_pid && matches!(class_name.as_str(), "Progman" | "WorkerW");
        let mut verified_url = None;
        let (policy, geometry) = if excluded_ids.contains(&id) || unverified_preview {
            (SurfacePolicy::Blocked, (rect.left, rect.top, width, height))
        } else if desktop_surface {
            let allowed = super::super::window_allowed(
                filters,
                detector.as_deref(),
                "Windows Explorer",
                if title.is_empty() {
                    "Program Manager"
                } else {
                    &title
                },
                pid as i32,
            );
            (
                if allowed {
                    SurfacePolicy::Allowed
                } else {
                    SurfacePolicy::Blocked
                },
                (rect.left, rect.top, width, height),
            )
        } else if let Some(meta) = metadata
            .get(&id)
            .filter(|meta| meta.pid == pid && meta.title == title)
        {
            if super::super::window_allowed(
                filters,
                detector.as_deref(),
                &meta.app_name,
                &meta.title,
                meta.pid as i32,
            ) && authorize_url(filters, &meta.app_name, &mut verified_url, || {
                committed_url(hwnd, pid, &meta.app_name)
            }) {
                (SurfacePolicy::Allowed, (rect.left, rect.top, width, height))
            } else {
                // Redact the conservative native region for blocked surfaces.
                (SurfacePolicy::Blocked, (rect.left, rect.top, width, height))
            }
        } else {
            (SurfacePolicy::Unknown, (rect.left, rect.top, width, height))
        };
        let window = NativeWindow {
            id,
            pid,
            class_name,
            title,
            x: geometry.0,
            y: geometry.1,
            width: geometry.2,
            height: geometry.3,
            policy,
            verified_url,
            opacity,
        };
        if overlaps_monitor(&window, monitor) {
            result.push(window);
        }
    }
    Ok(result)
}

pub(in crate::screenshot_privacy) fn capture(
    monitor: &MonitorData,
    filters: &WindowFilters,
    sources: ExclusionSources,
    excluded_ids: &[u32],
) -> Result<DynamicImage> {
    let before = snapshot(monitor, filters, sources, excluded_ids)?;
    compose(
        monitor,
        &before,
        |window| {
            let capture = PersistentCapture::new_privacy_window(window.id, window.pid)?;
            Ok(capture
                .get_latest_image_streaming(Duration::from_secs(2))?
                .into_rgba8())
        },
        || snapshot(monitor, filters, sources, excluded_ids),
    )
}
