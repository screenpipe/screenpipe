// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

// Strict CLI capture restores the per-window compositor from 0.4.58
// (69da71c072). Only authorized surfaces ever contribute pixels.
use crate::{capture_screenshot_by_window::WindowFilters, monitor::MonitorData};
use anyhow::{bail, Result};
use image::{DynamicImage, Rgba, RgbaImage};

#[cfg(target_os = "windows")]
mod native;
#[cfg(target_os = "windows")]
pub(super) use native::capture;
#[cfg(target_os = "windows")]
pub(super) use native::requires_isolated_include_capture;

#[derive(Debug, Clone, PartialEq, Eq)]
enum SurfacePolicy {
    Allowed,
    Blocked,
    Unknown,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SurfaceOpacity {
    Ordinary,
    PerPixel,
    Constant {
        alpha: u8,
        color_key: Option<[u8; 3]>,
    },
}

impl SurfaceOpacity {
    fn alpha(self) -> u8 {
        match self {
            Self::Constant { alpha, .. } => alpha,
            _ => 255,
        }
    }

    fn color_key(self) -> Option<[u8; 3]> {
        match self {
            Self::Constant { color_key, .. } => color_key,
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct NativeWindow {
    id: u32,
    pid: u32,
    class_name: String,
    title: String,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    policy: SurfacePolicy,
    verified_url: Option<String>,
    opacity: SurfaceOpacity,
}

fn overlaps_monitor(window: &NativeWindow, monitor: &MonitorData) -> bool {
    let right = i64::from(window.x) + i64::from(window.width);
    let bottom = i64::from(window.y) + i64::from(window.height);
    let monitor_right = i64::from(monitor.x) + i64::from(monitor.width);
    let monitor_bottom = i64::from(monitor.y) + i64::from(monitor.height);
    i64::from(window.x) < monitor_right
        && right > i64::from(monitor.x)
        && i64::from(window.y) < monitor_bottom
        && bottom > i64::from(monitor.y)
}

fn authorize_url(
    filters: &WindowFilters,
    app: &str,
    observed: &mut Option<String>,
    read: impl FnOnce() -> Option<String>,
) -> bool {
    if filters.should_capture_window_url(Some(app), None) {
        return true;
    }
    let Some(url) = read() else {
        return false;
    };
    // Match the retained UIA walker's committed Document contract. Bare
    // hostnames and browser-internal schemes are not document evidence.
    let web_document = url.split_once("://").is_some_and(|(scheme, _)| {
        scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https")
    });
    if !web_document || !filters.should_capture_window_url(Some(app), Some(&url)) {
        return false;
    }
    // Include the verified URL in the before/after scene comparison, even
    // when two same-title tabs would independently be allowed.
    *observed = Some(url);
    true
}

fn paint_black(output: &mut RgbaImage, window: &NativeWindow, monitor: &MonitorData) {
    let left = (i64::from(window.x) - i64::from(monitor.x)).max(0) as u32;
    let top = (i64::from(window.y) - i64::from(monitor.y)).max(0) as u32;
    let right = (i64::from(window.x) + i64::from(window.width) - i64::from(monitor.x))
        .clamp(0, i64::from(monitor.width)) as u32;
    let bottom = (i64::from(window.y) + i64::from(window.height) - i64::from(monitor.y))
        .clamp(0, i64::from(monitor.height)) as u32;
    for row in output
        .rows_mut()
        .skip(top as usize)
        .take(bottom.saturating_sub(top) as usize)
    {
        for pixel in row
            .skip(left as usize)
            .take(right.saturating_sub(left) as usize)
        {
            *pixel = Rgba([0, 0, 0, 255]);
        }
    }
}

/// WGC B8G8R8A8 surfaces are premultiplied. `imageops::overlay` expects straight
/// alpha and would multiply RGB a second time, darkening translucent windows.
fn overlay_wgc_premultiplied(
    output: &mut RgbaImage,
    foreground: &RgbaImage,
    x: i64,
    y: i64,
    opacity: SurfaceOpacity,
) {
    for (sx, sy, source) in foreground.enumerate_pixels() {
        let dx = x + i64::from(sx);
        let dy = y + i64::from(sy);
        if dx < 0 || dy < 0 || dx >= i64::from(output.width()) || dy >= i64::from(output.height()) {
            continue;
        }
        if opacity.color_key().is_some_and(|key| source.0[..3] == key) {
            continue;
        }
        let global_alpha = u32::from(opacity.alpha());
        let alpha = (u32::from(source[3]) * global_alpha + 127) / 255;
        if alpha == 0 {
            continue;
        }
        let background = output.get_pixel_mut(dx as u32, dy as u32);
        let inverse = 255 - alpha;
        for channel in 0..3 {
            background[channel] = ((u32::from(source[channel]) * global_alpha + 127) / 255
                + (u32::from(background[channel]) * inverse + 127) / 255)
                .min(255) as u8;
        }
        background[3] = 255;
    }
}

fn compose(
    monitor: &MonitorData,
    before: &[NativeWindow],
    mut read: impl FnMut(&NativeWindow) -> Result<RgbaImage>,
    observe: impl FnOnce() -> Result<Vec<NativeWindow>>,
) -> Result<DynamicImage> {
    let mut output = RgbaImage::from_pixel(monitor.width, monitor.height, Rgba([0, 0, 0, 255]));
    for window in before.iter().rev() {
        match window.policy {
            SurfacePolicy::Blocked | SurfacePolicy::Unknown => {
                paint_black(&mut output, window, monitor)
            }
            SurfacePolicy::Allowed => {
                let image = read(window)?;
                if (image.width(), image.height()) != (window.width, window.height) {
                    bail!(
                        "window {} ({}) capture geometry {}x{} != native {}x{}",
                        window.id,
                        window.class_name,
                        image.width(),
                        image.height(),
                        window.width,
                        window.height
                    );
                }
                // Blend alpha only onto pixels already proven safe; unused RGB cannot leak.
                overlay_wgc_premultiplied(
                    &mut output,
                    &image,
                    i64::from(window.x) - i64::from(monitor.x),
                    i64::from(window.y) - i64::from(monitor.y),
                    window.opacity,
                );
            }
        }
    }
    if observe()? != before {
        bail!("window scene changed during privacy capture");
    }
    Ok(DynamicImage::ImageRgba8(output))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strict_url_rules_require_the_committed_page_for_each_browser() {
        let rule = screenpipe_config::DomainRule {
            domain: "news.ycombinator.com".into(),
            include_subdomains: false,
            excluded_subdomains: vec![],
        };
        let blocked = WindowFilters::new(&[], &[], &["news.ycombinator.com".into()])
            .with_strict_capture_privacy(true);
        let allowed =
            WindowFilters::with_url_rules(&[], &[], &[], &[rule]).with_strict_capture_privacy(true);
        for app in ["Google Chrome", "msedge.exe"] {
            for (url, block_pass, allow_pass) in [
                (Some("https://github.com/"), true, false),
                (Some("https://news.ycombinator.com/"), false, true),
                (None, false, false),
                (Some("edge://settings"), false, false),
                (Some("chrome://version"), false, false),
                (Some("bad url"), false, false),
                (Some("chrome://news.ycombinator.com"), false, false),
                (Some("github.com"), false, false),
            ] {
                for (filters, expected) in [(&blocked, block_pass), (&allowed, allow_pass)] {
                    let mut observed = None;
                    assert_eq!(
                        authorize_url(filters, app, &mut observed, || url.map(str::to_owned)),
                        expected,
                        "{app} {url:?}"
                    );
                    assert_eq!(observed.as_deref(), url.filter(|_| expected));
                }
            }
        }
        assert!(authorize_url(&blocked, "Editor", &mut None, || panic!(
            "native app"
        )));
    }

    #[test]
    fn chrome_only_preserves_pixels_and_never_reads_excluded_surfaces() {
        let default = WindowFilters::new(&[], &["Chrome".into()], &[]);
        assert!(!default.requires_verified_capture());
        let filters = default.with_strict_capture_privacy(true);
        assert!(filters.requires_verified_capture());
        assert!(filters.is_valid("chrome.exe", "Tab"));
        assert!(!filters.is_valid("Editor", "Other"));
        assert!(authorize_url(&filters, "chrome.exe", &mut None, || panic!(
            "no URL rules"
        )));
        let monitor = MonitorData {
            name: "test".into(),
            width: 4,
            height: 1,
            x: 0,
            y: 0,
            is_primary: true,
        };
        let chrome = NativeWindow {
            id: 1,
            pid: 42,
            class_name: "Chrome".into(),
            title: "Tab".into(),
            x: 0,
            y: 0,
            width: 4,
            height: 1,
            policy: SurfacePolicy::Allowed,
            verified_url: None,
            opacity: SurfaceOpacity::Ordinary,
        };
        let blocked = NativeWindow {
            id: 2,
            x: 1,
            width: 1,
            policy: SurfacePolicy::Blocked,
            ..chrome.clone()
        };
        let unknown = NativeWindow {
            id: 3,
            x: 2,
            width: 1,
            policy: SurfacePolicy::Unknown,
            ..chrome.clone()
        };
        let scene = vec![blocked, unknown, chrome];
        let pixel = Rgba([18, 23, 42, 255]);
        let read = |window: &NativeWindow| {
            assert_eq!(window.id, 1);
            Ok(RgbaImage::from_pixel(4, 1, pixel))
        };
        let image = compose(&monitor, &scene, read, || Ok(scene.clone()))
            .unwrap()
            .into_rgba8();
        let black = Rgba([0, 0, 0, 255]);
        assert_eq!(
            image.pixels().copied().collect::<Vec<_>>(),
            [pixel, black, black, pixel]
        );
        let mut before = scene.clone();
        before[2].verified_url = Some("https://example.org/a".into());
        let mut after = before.clone();
        after[2].verified_url = Some("https://example.org/b".into());
        assert!(compose(&monitor, &before, read, || Ok(after)).is_err());
    }

    #[test]
    fn overlap_math_rejects_adjacent_windows() {
        let window = NativeWindow {
            id: 1,
            pid: 1,
            class_name: "test".into(),
            title: "test".into(),
            x: 100,
            y: 0,
            width: 10,
            height: 10,
            verified_url: None,
            policy: SurfacePolicy::Allowed,
            opacity: SurfaceOpacity::Ordinary,
        };
        let monitor = MonitorData {
            name: "test".into(),
            width: 100,
            height: 100,
            x: 0,
            y: 0,
            is_primary: true,
        };
        assert!(!overlaps_monitor(&window, &monitor));
    }

    #[test]
    fn premultiplied_alpha_is_not_multiplied_twice() {
        let mut output = RgbaImage::from_pixel(1, 1, Rgba([0, 0, 0, 255]));
        let foreground = RgbaImage::from_pixel(1, 1, Rgba([100, 50, 25, 128]));
        overlay_wgc_premultiplied(&mut output, &foreground, 0, 0, SurfaceOpacity::Ordinary);
        assert_eq!(output.get_pixel(0, 0), &Rgba([100, 50, 25, 255]));
    }

    #[test]
    fn alpha_zero_ignores_rgb_payload() {
        let mut output = RgbaImage::from_pixel(1, 1, Rgba([7, 8, 9, 255]));
        let foreground = RgbaImage::from_pixel(1, 1, Rgba([255, 1, 200, 0]));
        overlay_wgc_premultiplied(&mut output, &foreground, 0, 0, SurfaceOpacity::PerPixel);
        assert_eq!(output.get_pixel(0, 0), &Rgba([7, 8, 9, 255]));
    }

    #[test]
    fn global_opacity_preserves_half_cyan_over_black() {
        let mut output = RgbaImage::from_pixel(1, 1, Rgba([0, 0, 0, 255]));
        let foreground = RgbaImage::from_pixel(1, 1, Rgba([0, 255, 255, 255]));
        overlay_wgc_premultiplied(
            &mut output,
            &foreground,
            0,
            0,
            SurfaceOpacity::Constant {
                alpha: 128,
                color_key: None,
            },
        );
        assert_eq!(output.get_pixel(0, 0), &Rgba([0, 128, 128, 255]));
    }

    #[test]
    fn global_opacity_scales_premultiplied_rgb_once() {
        let mut output = RgbaImage::from_pixel(1, 1, Rgba([0, 0, 0, 255]));
        let foreground = RgbaImage::from_pixel(1, 1, Rgba([100, 50, 25, 128]));
        overlay_wgc_premultiplied(
            &mut output,
            &foreground,
            0,
            0,
            SurfaceOpacity::Constant {
                alpha: 128,
                color_key: None,
            },
        );
        assert_eq!(output.get_pixel(0, 0), &Rgba([50, 25, 13, 255]));
    }
}
