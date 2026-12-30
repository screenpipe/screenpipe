// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

// Type the opening question, then add each complete source in one update.
pub(super) fn draft_steps(prompt: &str) -> impl Iterator<Item = &str> {
    let question = prompt.lines().next().unwrap_or_default();
    let mut remaining = &prompt[question.len()..];
    question
        .char_indices()
        .map(move |(i, c)| &question[i..i + c.len_utf8()])
        .chain(std::iter::from_fn(move || {
            if remaining.is_empty() {
                return None;
            }
            let end = remaining
                .match_indices("\n\n")
                .find(|(i, _)| *i > 0)
                .map_or(remaining.len(), |(i, _)| i);
            let (part, tail) = remaining.split_at(end);
            remaining = tail;
            Some(part)
        }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn draft_is_exact_and_never_split_inside_unicode() {
        let prompt =
            "Where did I leave off?\n\nRecent titles\n\nEditor · Café 📝\n\nCalendar · Review";
        let parts: Vec<_> = draft_steps(prompt).collect();
        assert_eq!(parts.concat(), prompt);
        assert_eq!(parts[0], "W");
        assert_eq!(parts.last(), Some(&"\n\nCalendar · Review"));
    }
}
