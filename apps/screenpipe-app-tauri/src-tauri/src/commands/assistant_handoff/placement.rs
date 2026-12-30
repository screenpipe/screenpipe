// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

pub(super) fn position(
    [x, y, w, _]: [f64; 4],
    [left, top, width, height]: [f64; 4],
    scale: f64,
) -> (i32, i32) {
    let clamp = |v: f64, min: f64, span: f64, size: f64| {
        let inset = 12. * scale;
        v.clamp(
            min + inset,
            (min + span - size * scale - inset).max(min + inset),
        )
        .round() as i32
    };
    (
        clamp(x + w / 2. - 211. * scale, left, width, 422.),
        clamp(y + 12. * scale, top, height, 54.),
    )
}

pub(super) fn keep_waiting(native_active: bool, seen: bool, elapsed_secs: u64) -> bool {
    native_active || elapsed_secs < if seen { 15 } else { 20 }
}

pub(super) fn dock(
    [x, y, w, h]: [f64; 4],
    [fx, fy, fw, fh]: [f64; 4],
    scale: f64,
) -> Option<(i32, i32)> {
    let cx = fx + fw / 2.;
    if fw < 80. || fh <= 0. || cx < x || cx > x + w || fy < y || fy > y + h {
        return None;
    }
    // Leave room for the attachment toolbar above the editable text.
    let above = fy - 118. * scale;
    let below = fy + fh + 28. * scale;
    let top = if above >= y + 12. * scale {
        above
    } else if below + 66. * scale <= y + h {
        below
    } else {
        return None;
    };
    Some(position(
        [fx, top - 12. * scale, fw, fh],
        [x, y, w, h],
        scale,
    ))
}
pub(super) fn glide(from: (i32, i32), to: (i32, i32), t: f64) -> (i32, i32) {
    let ease = t * t * (3. - 2. * t);
    let lerp = |a: i32, b: i32| (a as f64 + (b - a) as f64 * ease).round() as i32;
    (lerp(from.0, to.0), lerp(from.1, to.1))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tracks_expanding_composer() {
        let area = [0., 33., 1512., 949.];
        let a = dock(area, [553., 886., 640., 32.], 1.).unwrap();
        let b = dock(area, [553., 745., 640., 186.], 1.).unwrap();
        assert_eq!(a, (662, 768));
        assert_eq!(b, (662, 627));
        assert_eq!(glide(a, b, 1.), b);
        assert!(glide(a, b, 0.5).1 < a.1);
        assert!(dock(area, [553., 40., 640., 32.], 1.).unwrap().1 > 72);
        assert!(dock(area, [-800., 40., 640., 32.], 1.).is_none());
    }
    #[test]
    fn fullscreen_transition_keeps_native_assistant_alive_without_chat_tree() {
        assert!(keep_waiting(true, true, 5));
        assert!(keep_waiting(false, true, 5));
        assert!(!keep_waiting(false, true, 16));
        assert!(!keep_waiting(false, false, 21));
    }

    #[test]
    fn follows_drag_and_resize() {
        let area = [0., 0., 1440., 900.];
        assert_eq!(position([100., 80., 800., 700.], area, 1.), (289, 92));
        assert_eq!(position([300., 120., 1000., 700.], area, 1.), (589, 132));
    }
    #[test]
    fn alternate_display_and_edges() {
        assert_eq!(
            position([-1100., -100., 800., 700.], [-1440., 24., 1440., 876.], 1.),
            (-911, 36)
        );
        assert_eq!(
            position([2400., 0., 1200., 900.], [1920., 0., 1920., 1080.], 1.5),
            (2684, 18)
        );
        assert_eq!(
            position([1300., 850., 500., 600.], [0., 0., 1440., 900.], 1.),
            (1006, 834)
        );
    }
}
