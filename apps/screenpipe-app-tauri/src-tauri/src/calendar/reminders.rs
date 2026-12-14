// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Calendar reminders run independently of capture and the meeting detector.
//! Calendar snapshots replace the schedule; a local clock drives delivery.
//! Only hashed identities and occurrence times are persisted, never join URLs,
//! titles or attendees. Receipts survive dismissals, inbox deletion and restart.

use super::{snapshots, CalendarEventItem, CalendarSource, ReminderParticipation};
use crate::store::SettingsStore;
use chrono::{DateTime, Utc};
use screenpipe_engine::meeting_watcher::meeting_url_identity;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{btree_map::Entry, BTreeMap};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tracing::{info, warn};

const DEFAULT_LEAD_SECONDS: i64 = 30;
const MAX_LEAD_SECONDS: i64 = 30 * 60;
const RETENTION_SECONDS: i64 = 7 * 24 * 60 * 60;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MeetingPrewarmEvent {
    pub title: String,
    pub start: String,
    pub end: String,
    pub meeting_url: Option<String>,
    pub seconds_until_start: i64,
    #[serde(default)]
    pub invited: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub overlaps: Vec<MeetingOverlap>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MeetingOverlap {
    pub title: String,
    pub start_display: String,
    pub detail: String,
    pub meeting_url: Option<String>,
    pub calendar_event_url: Option<String>,
}

const MAX_OVERLAPS: usize = 2;

fn copy_preference(event: &CalendarEventItem) -> (u8, bool) {
    let evidence = match event.reminder_participation {
        ReminderParticipation::Accepted => 4,
        ReminderParticipation::Invited => 3,
        ReminderParticipation::Declined => 2,
        ReminderParticipation::NotInvited => 1,
        ReminderParticipation::Unknown => 0,
    };
    (evidence, account_scoped_meet_url(event).is_some())
}

fn reminder_group(
    due: &mut Vec<(Occurrence, CalendarEventItem)>,
) -> Vec<(Occurrence, CalendarEventItem)> {
    due.sort_by(|(left, left_event), (right, right_event)| {
        right_event
            .reminder_participation
            .cmp(&left_event.reminder_participation)
            .then(left.start.cmp(&right.start))
            .then(left.room_key.cmp(&right.room_key))
    });
    let Some((first, _)) = due
        .first()
        .filter(|(_, event)| event.reminder_participation >= ReminderParticipation::Unknown)
    else {
        due.clear();
        return Vec::new();
    };
    let (start, end) = (first.start, first.end);
    let (group, remaining) = std::mem::take(due)
        .into_iter()
        .filter(|(_, event)| event.reminder_participation != ReminderParticipation::Declined)
        .partition(|(occurrence, _)| occurrence.start < end && occurrence.end > start);
    *due = remaining;
    group
}

fn overlap_details(event: &CalendarEventItem) -> MeetingOverlap {
    let detail = match event.reminder_participation {
        ReminderParticipation::Accepted => crate::localization::ui_text("Accepted or hosting"),
        ReminderParticipation::Invited => crate::localization::ui_text("You’re invited"),
        ReminderParticipation::Unknown => crate::localization::ui_text("Invite status unknown"),
        _ => crate::localization::ui_text("You’re not invited"),
    };
    let meeting_url = (event.reminder_participation >= ReminderParticipation::Invited)
        .then(|| account_scoped_meet_url(event).or_else(|| event.meeting_url.clone()))
        .flatten();
    let calendar_event_url = (event.reminder_participation == ReminderParticipation::Unknown)
        .then(|| event.calendar_event_url.as_deref())
        .flatten()
        .and_then(|raw| {
            let url = url::Url::parse(raw).ok()?;
            let calendar_host = match url.host_str() {
                Some("calendar.google.com") => true,
                Some("www.google.com") => url.path() == "/calendar/event",
                _ => false,
            };
            (url.scheme() == "https" && calendar_host).then(|| url.to_string())
        });
    MeetingOverlap {
        title: event.title.clone(),
        start_display: event.start_display.clone(),
        detail,
        meeting_url,
        calendar_event_url,
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Occurrence {
    provider_key: String,
    room_key: String,
    start: i64,
    end: i64,
}

impl Occurrence {
    fn from_event(source: CalendarSource, event: &CalendarEventItem) -> Option<Self> {
        if event.is_all_day {
            return None;
        }
        let start = DateTime::parse_from_rfc3339(&event.start).ok()?.timestamp();
        let end = DateTime::parse_from_rfc3339(&event.end).ok()?.timestamp();
        if end <= start {
            return None;
        }
        // A join reminder needs an actual supported conference link. Native
        // calendars can put arbitrary document URLs in their URL field.
        let room = meeting_url_identity(event.meeting_url.as_deref()?)?;
        let room_key = digest(&format!("{room}|{start}"));
        let provider_key = if event.id.is_empty() {
            room_key.clone()
        } else {
            digest(&format!(
                "{source:?}|{}|{}|{start}",
                event.calendar_name, event.id
            ))
        };
        Some(Self {
            provider_key,
            room_key,
            start,
            end,
        })
    }

    fn keys(&self) -> [&str; 2] {
        [&self.provider_key, &self.room_key]
    }
}

fn digest(value: &str) -> String {
    format!("{:x}", Sha256::digest(value.as_bytes()))
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Disposition {
    Emitted,
    Removed,
    AlreadyJoined,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Receipt {
    expires_at: i64,
    disposition: Disposition,
}

#[derive(Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Ledger {
    // Persist the last observed identities per provider so a deletion noticed
    // after restart also retires stale copies in another calendar source.
    observed: BTreeMap<CalendarSource, BTreeMap<String, Occurrence>>,
    receipts: BTreeMap<String, Receipt>,
}

impl Ledger {
    fn record(&mut self, occurrence: &Occurrence, disposition: Disposition) {
        // Remember every provider alias of this occurrence, so editing one
        // copy's join URL cannot bypass a dismissal recorded through another.
        let aliases: Vec<_> = self
            .observed
            .values()
            .flat_map(|events| events.values())
            .filter(|event| event.room_key == occurrence.room_key)
            .flat_map(|event| event.keys().map(str::to_owned))
            .chain(occurrence.keys().map(str::to_owned))
            .collect();
        for key in aliases {
            self.receipts.insert(
                key,
                Receipt {
                    expires_at: occurrence.end + RETENTION_SECONDS,
                    disposition: disposition.clone(),
                },
            );
        }
    }

    fn suppressed(&self, occurrence: &Occurrence) -> bool {
        occurrence
            .keys()
            .iter()
            .any(|key| self.receipts.contains_key(*key))
    }

    fn reconcile(&mut self, snapshot: &snapshots::CalendarSnapshots, now: i64) {
        self.receipts.retain(|_, receipt| receipt.expires_at > now);
        for previous in self.observed.values_mut() {
            previous.retain(|_, event| event.end + RETENTION_SECONDS > now);
        }
        // Sources that have not refreshed yet are deliberately untouched.
        // The first native snapshot at startup cannot delete Google's events.
        for (source, events) in &snapshot.sources {
            let current: BTreeMap<_, _> = events
                .iter()
                .filter_map(|event| Occurrence::from_event(source.clone(), event))
                .filter(|event| event.end + RETENTION_SECONDS > now)
                .map(|event| (event.provider_key.clone(), event))
                .collect();
            if let Some(previous) = self.observed.insert(source.clone(), current.clone()) {
                for (key, occurrence) in previous {
                    if !current.contains_key(&key) && occurrence.start > now {
                        self.record(&occurrence, Disposition::Removed);
                    }
                }
            }
        }
    }

    fn due(
        &self,
        snapshot: &snapshots::CalendarSnapshots,
        now: i64,
        lead: i64,
    ) -> Vec<(Occurrence, CalendarEventItem)> {
        let mut due = BTreeMap::new();
        for (source, events) in &snapshot.sources {
            for event in events {
                let Some(occurrence) = Occurrence::from_event(source.clone(), event) else {
                    continue;
                };
                // Never catch up a reminder for a call that has already started
                // after sleep or a clock jump. Late discovery before start is OK.
                if occurrence.start > now
                    && occurrence.start - now <= lead
                    && !self.suppressed(&occurrence)
                {
                    match due.entry(occurrence.room_key.clone()) {
                        Entry::Vacant(entry) => {
                            entry.insert((occurrence, event.clone()));
                        }
                        // A native or ICS copy can lack the account known by a
                        // connected Google calendar for the same occurrence.
                        Entry::Occupied(mut entry)
                            if copy_preference(event) > copy_preference(&entry.get().1) =>
                        {
                            entry.insert((occurrence, event.clone()));
                        }
                        Entry::Occupied(_) => {}
                    }
                }
            }
        }
        due.into_values().collect()
    }
}

pub(crate) fn preferences(prefs: Option<&Value>) -> (bool, i64) {
    let enabled = prefs
        .and_then(|p| p.get("meetingReminders"))
        .and_then(Value::as_bool)
        // Preserve the opt-out of users who disabled the formerly shared toggle.
        .or_else(|| {
            prefs
                .and_then(|p| p.get("meetingLiveNotes"))
                .and_then(Value::as_bool)
        })
        .unwrap_or(true);
    let lead = prefs
        .and_then(|p| p.get("meetingReminderLeadSeconds"))
        .and_then(Value::as_i64)
        .unwrap_or(DEFAULT_LEAD_SECONDS)
        .clamp(1, MAX_LEAD_SECONDS);
    (enabled, lead)
}

pub(crate) fn enabled(app: &AppHandle) -> bool {
    SettingsStore::get(app)
        .ok()
        .flatten()
        .map(|settings| preferences(settings.extra.get("notificationPrefs")).0)
        .unwrap_or(false)
}

fn read_ledger(path: &Path) -> std::io::Result<Ledger> {
    match std::fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|error| std::io::Error::new(std::io::ErrorKind::InvalidData, error)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Ledger::default()),
        Err(error) => Err(error),
    }
}

fn write_ledger(path: &Path, ledger: &Ledger) -> std::io::Result<()> {
    let json = serde_json::to_string(ledger)?;
    screenpipe_core::memories::external_sync::write_atomic_full(path, &json).map(|_| ())
}

async fn persist(path: &Path, ledger: &Ledger) -> Result<(), String> {
    let path = path.to_path_buf();
    let ledger = ledger.clone();
    tokio::task::spawn_blocking(move || write_ledger(&path, &ledger))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("kind={:?} os_code={:?}: {e}", e.kind(), e.raw_os_error()))
}

pub(crate) fn report_failure(stage: &str, cause: &str) {
    warn!(
        stage,
        cause,
        outcome = "reminder_withheld",
        "meeting reminder scheduler failed"
    );
}

pub(crate) fn start(app: AppHandle) {
    let snapshots = snapshots::subscribe();
    let path = screenpipe_core::paths::default_screenpipe_data_dir().join("meeting-reminders.json");
    tauri::async_runtime::spawn(run(app, path, snapshots));
}

async fn run(
    app: AppHandle,
    path: PathBuf,
    mut snapshots: tokio::sync::watch::Receiver<snapshots::CalendarSnapshots>,
) {
    let read_path = path.clone();
    let mut ledger = match tokio::task::spawn_blocking(move || read_ledger(&read_path)).await {
        Ok(Ok(ledger)) => ledger,
        result => {
            // Resetting corrupt state would re-suggest rejected meetings.
            let cause = match result {
                Ok(Err(error)) => format!(
                    "kind={:?} os_code={:?}: {error}",
                    error.kind(),
                    error.raw_os_error()
                ),
                Err(error) => error.to_string(),
                _ => unreachable!(),
            };
            report_failure("ledger_read", &cause);
            return;
        }
    };
    let mut snapshot = snapshots.borrow_and_update().clone();
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    info!("meeting reminder scheduler started");
    loop {
        tokio::select! {
            _ = tick.tick() => {},
            changed = snapshots.changed() => {
                if changed.is_err() { return; }
                snapshot = snapshots.borrow_and_update().clone();
            }
        }
        // Prefer the latest schedule even when a tick and a deletion arrived
        // together; a timer must never keep a removed event alive.
        if snapshots.has_changed().unwrap_or(false) {
            snapshot = snapshots.borrow_and_update().clone();
        }
        let now = Utc::now().timestamp();
        let mut next = ledger.clone();
        next.reconcile(&snapshot, now);
        if next != ledger {
            if let Err(cause) = persist(&path, &next).await {
                report_failure("snapshot_write", &cause);
                // Do not emit from stale rejection/deletion state.
                tokio::time::sleep(Duration::from_secs(10)).await;
                continue;
            }
            ledger = next;
        }
        let Ok(Some(settings)) = SettingsStore::get(&app) else {
            continue;
        };
        let (enabled, lead) = preferences(settings.extra.get("notificationPrefs"));
        if !enabled || crate::notifications::gate::suppressed_now(&app, Some("meeting"), None) {
            continue;
        }
        let mut eligible = ledger.due(&snapshot, now, lead);
        if !eligible
            .iter()
            .any(|(_, event)| event.reminder_participation >= ReminderParticipation::Unknown)
        {
            continue;
        }
        match active_bound_event(&app).await {
            Ok(Some(bound)) => {
                let mut checked = ledger.clone();
                eligible.retain(|(occurrence, _)| {
                    let joined = matches_bound_event(&snapshot, occurrence, &bound);
                    if joined {
                        checked.record(occurrence, Disposition::AlreadyJoined);
                    }
                    !joined
                });
                if checked != ledger {
                    if let Err(cause) = persist(&path, &checked).await {
                        report_failure("receipt_write", &cause);
                        continue;
                    }
                    ledger = checked;
                }
            }
            Ok(None) => {}
            Err(cause) => {
                report_failure("active_meeting_read", &cause);
                continue;
            }
        }

        loop {
            let group = reminder_group(&mut eligible);
            let Some((primary, event)) = group.first() else {
                break;
            };
            if primary.start <= Utc::now().timestamp() {
                eligible.extend(group.into_iter().skip(1));
                continue;
            }
            let mut next = ledger.clone();
            for (occurrence, _) in &group {
                next.record(occurrence, Disposition::Emitted);
            }
            // Reserve the whole offer before publishing, just as for a single
            // reminder. A newly arrived calendar snapshot can still cancel it.
            if let Err(cause) = persist(&path, &next).await {
                report_failure("receipt_write", &cause);
                break;
            }
            let seconds_until_start = primary.start - Utc::now().timestamp();
            if snapshots.has_changed().unwrap_or(false) || seconds_until_start <= 0 {
                if let Err(cause) = persist(&path, &ledger).await {
                    report_failure("receipt_rollback", &cause);
                    return;
                }
                break;
            }
            let mut overlaps: Vec<_> = group
                .iter()
                .skip(1)
                .take(MAX_OVERLAPS)
                .map(|(_, event)| overlap_details(event))
                .collect();
            if let Some(last) = overlaps
                .last_mut()
                .filter(|_| group.len() > MAX_OVERLAPS + 1)
            {
                last.detail.push_str(&crate::localization::ui_format(
                    " · {count} more in calendar",
                    &[("count", (group.len() - MAX_OVERLAPS - 1).to_string())],
                ));
            }
            if let Err(error) = publish_reminder(event.clone(), seconds_until_start, overlaps) {
                report_failure("event_publish", &error.to_string());
                if let Err(cause) = persist(&path, &ledger).await {
                    report_failure("receipt_rollback", &cause);
                    return;
                }
                break;
            }
            ledger = next;
            info!(occurrence = %primary.provider_key, seconds_until_start,
                outcome = "event_emitted", "meeting reminder event published");
        }
    }
}

/// Google session indexes depend on the browser's sign-in order. Use the
/// calendar account itself, and disclose it only to Google's HTTPS Meet host.
fn account_scoped_meet_url(event: &CalendarEventItem) -> Option<String> {
    let email = event.reminder_account_email.as_deref()?.trim();
    let (local, domain) = email.split_once('@')?;
    if local.is_empty()
        || domain.is_empty()
        || domain.contains('@')
        || email.contains(['/', '?', '#', ',', ';'])
        || email.chars().any(char::is_whitespace)
    {
        return None;
    }

    let mut url = url::Url::parse(event.meeting_url.as_deref()?).ok()?;
    if url.scheme() != "https" || url.host_str() != Some("meet.google.com") {
        return None;
    }
    let mut query = url::form_urlencoded::Serializer::new(String::new());
    query.extend_pairs(url.query_pairs().filter(|(key, _)| key != "authuser"));
    query.append_pair("authuser", email);
    url.set_query(Some(&query.finish()));
    Some(url.into())
}

fn publish_reminder(
    event: CalendarEventItem,
    seconds_until_start: i64,
    overlaps: Vec<MeetingOverlap>,
) -> anyhow::Result<()> {
    let meeting_url = account_scoped_meet_url(&event).or(event.meeting_url);
    screenpipe_events::send_event(
        "meeting_about_to_start",
        MeetingPrewarmEvent {
            title: event.title,
            start: event.start,
            end: event.end,
            meeting_url,
            seconds_until_start,
            invited: event.reminder_participation >= ReminderParticipation::Invited,
            overlaps,
        },
    )
}

fn matches_bound_event(
    snapshot: &snapshots::CalendarSnapshots,
    occurrence: &Occurrence,
    bound: &str,
) -> bool {
    !bound.is_empty()
        && snapshot.sources.iter().any(|(source, events)| {
            events.iter().any(|event| {
                event.id == bound
                    && Occurrence::from_event(source.clone(), event)
                        .is_some_and(|candidate| candidate.room_key == occurrence.room_key)
            })
        })
}

/// Use the bound occurrence so an active call never hides the next one.
async fn active_bound_event(app: &AppHandle) -> Result<Option<String>, String> {
    let Some(state) = app.try_state::<crate::recording::RecordingState>() else {
        return Ok(None);
    };
    let db = {
        let core = state.server.lock().await;
        core.as_ref().map(|core| core.db.clone())
    };
    let Some(db) = db else { return Ok(None) };
    let Some(active) = db
        .get_most_recent_active_meeting()
        .await
        .map_err(|error| error.to_string())?
    else {
        return Ok(None);
    };
    db.meeting_calendar_event_id(active.id)
        .await
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests;
