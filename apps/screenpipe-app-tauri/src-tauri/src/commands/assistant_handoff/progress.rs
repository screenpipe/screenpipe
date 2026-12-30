// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
use std::time::Duration;

#[derive(Default)]
pub(super) struct Progress {
    saw_draft: bool,
    streaming: bool,
    ready: Option<Duration>,
}
impl Progress {
    pub(super) fn observe(
        &mut self,
        matched: bool,
        editing: bool,
        stop: bool,
        copy: bool,
        feedback: bool,
        now: Duration,
    ) -> &'static str {
        if matched && editing && !self.streaming && !feedback {
            self.saw_draft = true;
            return "draft";
        }
        if !matched || editing {
            *self = Self::default();
            return "draft";
        }
        if stop {
            self.streaming = true;
            self.ready = None;
        }
        // A short response can finish between samples. Only an assistant-
        // specific action after our own draft counts in that case.
        if self.saw_draft && feedback {
            self.streaming = true;
        }
        if !self.streaming {
            return "draft";
        }
        if stop || !(copy || feedback) {
            self.ready = None;
            return "waiting";
        }
        if now.saturating_sub(*self.ready.get_or_insert(now)) >= Duration::from_secs(3) {
            "return"
        } else {
            "countdown"
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn short_replies_require_a_draft_and_feedback() {
        let mut p = Progress::default();
        assert_eq!(
            p.observe(true, false, false, false, true, Duration::ZERO),
            "draft"
        );
        assert_eq!(
            p.observe(true, true, false, false, false, Duration::ZERO),
            "draft"
        );
        assert_eq!(
            p.observe(true, false, false, true, false, Duration::from_secs(1)),
            "draft"
        );
        assert_eq!(
            p.observe(true, false, false, true, true, Duration::from_secs(2)),
            "countdown"
        );
        assert_eq!(
            p.observe(true, false, false, true, true, Duration::from_secs(5)),
            "return"
        );
    }
    #[test]
    fn never_infer_completion_from_a_draft_a_copy_button_or_time_alone() {
        let mut p = Progress::default();
        for (matched, editing, stop, copy) in [
            (false, false, true, false),
            (true, true, true, true),
            (true, false, false, true),
        ] {
            assert_eq!(
                p.observe(matched, editing, stop, copy, false, Duration::from_secs(50)),
                "draft"
            );
        }
    }
    #[test]
    fn requires_a_matching_stream_and_three_continuous_seconds_of_completion() {
        let mut p = Progress::default();
        let mut tick = |stop, copy, seconds| {
            p.observe(true, false, stop, copy, false, Duration::from_secs(seconds))
        };
        assert_eq!(tick(true, false, 1), "waiting");
        assert_eq!(tick(false, false, 2), "waiting");
        assert_eq!(tick(false, true, 4), "countdown");
        assert_eq!(tick(true, true, 6), "waiting");
        assert_eq!(tick(false, true, 7), "countdown");
        assert_eq!(tick(false, true, 9), "countdown");
        assert_eq!(tick(false, true, 10), "return");
    }
    #[test]
    fn losing_the_question_or_editing_cancels_return() {
        for (matched, editing) in [(false, false), (true, true)] {
            let mut p = Progress::default();
            p.observe(true, false, true, false, false, Duration::ZERO);
            p.observe(true, false, false, true, false, Duration::from_secs(1));
            p.observe(matched, editing, false, true, false, Duration::from_secs(2));
            assert_eq!(
                p.observe(true, false, false, true, false, Duration::from_secs(5)),
                "draft"
            );
        }
    }
}
