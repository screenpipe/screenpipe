// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use serde_json::{json, Value};
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

const CHOICE_STORE: &str = "meeting-join-choice.json";
const LAST_CHOICE: &str = "lastChoice";

fn choice_store(
    app: &AppHandle,
) -> tauri_plugin_store::Result<std::sync::Arc<tauri_plugin_store::Store<tauri::Wry>>> {
    app.store_builder(CHOICE_STORE).disable_auto_save().build()
}

pub(super) fn prepare_payload(
    payload: &str,
    mode: Option<&str>,
    last_choice: Option<&str>,
) -> String {
    let Ok(mut value) = serde_json::from_str::<Value>(payload) else {
        return payload.to_owned();
    };
    let Some(actions) = value.get_mut("actions").and_then(Value::as_array_mut) else {
        return payload.to_owned();
    };
    let mode = match mode {
        Some("ask") => "ask",
        Some("always-hd") => "always-hd",
        _ => "remember",
    };
    let hd_offered = actions.iter().any(|action| {
        action["type"] == "api"
            && action["url"] == "/capture/hd/start"
            && action["method"] == "POST"
            && action["body"].is_object()
    });
    let mut has_join = false;
    for action in actions.iter_mut().filter_map(Value::as_object_mut) {
        action.remove("remember_meeting_join_choice");
        if action.get("type").and_then(Value::as_str) == Some("meeting_join")
            && action
                .get("url")
                .and_then(Value::as_str)
                .is_some_and(|url| !url.is_empty())
        {
            has_join = true;
            if hd_offered && mode == "remember" {
                action.insert("remember_meeting_join_choice".into(), json!(true));
            }
        }
    }
    if !has_join {
        return payload.to_owned();
    }
    value["meetingJoinMode"] = json!(mode);
    value["meetingJoinLastChoice"] = match last_choice {
        Some(choice @ ("standard" | "hd")) => json!(choice),
        _ => Value::Null,
    };
    value.to_string()
}

pub(crate) fn with_preference(app: &AppHandle, payload: &str) -> String {
    let settings = crate::store::SettingsStore::get(app).ok().flatten();
    let mode = settings
        .as_ref()
        .and_then(|s| s.extra.get("notificationPrefs"))
        .and_then(|p| p.get("meetingJoinMode"))
        .and_then(Value::as_str);
    let last = choice_store(app).ok().and_then(|s| s.get(LAST_CHOICE));
    prepare_payload(payload, mode, last.as_ref().and_then(Value::as_str))
}

pub(crate) fn remember(app: &AppHandle, hd: bool) {
    let result = choice_store(app).and_then(|store| {
        store.set(LAST_CHOICE, json!(if hd { "hd" } else { "standard" }));
        store.save()
    });
    if let Err(error) = result {
        tracing::warn!(%error, "Could not save meeting join choice");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_eligible_remember_actions_update_the_preference() {
        let payload = json!({"actions": [
            {"type": "meeting_join", "url": "https://example.test/meet", "remember_meeting_join_choice": true},
            {"type": "api", "url": "/capture/hd/start", "method": "POST", "body": {}}
        ]});
        for (mode, expected) in [
            (None, "remember"),
            (Some("ask"), "ask"),
            (Some("always-hd"), "always-hd"),
            (Some("old"), "remember"),
        ] {
            let prepared: Value =
                serde_json::from_str(&prepare_payload(&payload.to_string(), mode, Some("hd")))
                    .unwrap();
            assert_eq!(prepared["meetingJoinMode"], expected);
            assert_eq!(prepared["meetingJoinLastChoice"], "hd");
            assert_eq!(
                prepared["actions"][0]["remember_meeting_join_choice"].as_bool(),
                (expected == "remember").then_some(true)
            );
        }
        let fallback: Value = serde_json::from_str(&prepare_payload(
            &payload
                .to_string()
                .replace("/capture/hd/start", "/unrelated"),
            None,
            Some("hd"),
        ))
        .unwrap();
        assert_eq!(fallback["meetingJoinLastChoice"], "hd");
        assert!(fallback["actions"][0]
            .get("remember_meeting_join_choice")
            .is_none());
    }
}
