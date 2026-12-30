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

#[cfg(test)]
mod tests {
    use super::*;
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
