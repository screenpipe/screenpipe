// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use super::search::OptionalPipePerms;
use crate::server::AppState;
use axum::{
    extract::{Query, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use oasgen::{oasgen, OaSchema};
use screenpipe_core::starred_intervals::{
    SaveStarredError, SaveStarredRequest, StarredIntervalStore, StoredStarredSession,
};
use screenpipe_db::DatabaseManager;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    sync::{atomic::Ordering, Arc},
    time::Duration,
};

const DB_ENRICH_TIMEOUT: Duration = Duration::from_millis(50);

type Error = (StatusCode, Json<Value>);
fn error(status: StatusCode, message: &str) -> Error {
    (status, Json(json!({"error": message})))
}

pub(crate) fn stamp(t: DateTime<Utc>) -> String {
    screenpipe_core::starred_intervals::stamp(t)
}

pub(crate) async fn reconcile_starred_intervals_with_db(
    store: Arc<StarredIntervalStore>,
    db: Arc<DatabaseManager>,
) {
    for session in store.all_sessions() {
        if let Err(error) = db
            .sync_starred_session(
                &session.id,
                &session.start,
                &session.end,
                session.hd_requested,
                session.revision,
            )
            .await
        {
            tracing::warn!(%error, id = %session.id, "deferred starred session SQLite sync failed");
        }
    }
    if let Ok(rows) = db.all_starred_sessions_raw().await {
        if let Err(error) = store.import_from_db_async(rows).await {
            tracing::warn!(%error, "could not import existing starred sessions from SQLite");
        }
    }
}

pub(crate) fn spawn_independent_db_sync(
    db: Arc<DatabaseManager>,
    session: StoredStarredSession,
) -> tokio::sync::oneshot::Receiver<()> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    tokio::spawn(async move {
        if let Err(error) = db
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
    rx
}

async fn try_import_from_db_bounded(store: &Arc<StarredIntervalStore>, db: &DatabaseManager) {
    let _ = tokio::time::timeout(DB_ENRICH_TIMEOUT, async {
        if let Ok(rows) = db.all_starred_sessions_raw().await {
            let _ = store.import_from_db_async(rows).await;
        }
    })
    .await;
}

async fn intervals_have_audio_bounded(
    db: &DatabaseManager,
    sessions: &[StoredStarredSession],
) -> Vec<bool> {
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

#[derive(OaSchema, Serialize)]
pub(crate) struct StarredSession {
    pub id: String,
    pub start: String,
    pub end: String,
    pub hd_requested: bool,
    pub revision: i64,
    pub has_audio: bool,
}
impl From<screenpipe_db::StarredSession> for StarredSession {
    fn from(s: screenpipe_db::StarredSession) -> Self {
        Self {
            id: s.id,
            start: s.start,
            end: s.end,
            hd_requested: s.hd_requested,
            revision: s.revision,
            has_audio: s.has_audio,
        }
    }
}
impl StarredSession {
    fn from_stored(s: StoredStarredSession, has_audio: bool) -> Self {
        Self {
            id: s.id,
            start: s.start,
            end: s.end,
            hd_requested: s.hd_requested,
            revision: s.revision,
            has_audio,
        }
    }
}

#[derive(OaSchema, Deserialize)]
pub(crate) struct ListQuery {
    pub start_time: Option<DateTime<Utc>>,
    pub end_time: Option<DateTime<Utc>>,
    pub id: Option<String>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}
#[derive(OaSchema, Serialize)]
pub(crate) struct SessionList {
    pub data: Vec<StarredSession>,
}

#[oasgen]
pub(crate) async fn list(
    Query(query): Query<ListQuery>,
    State(state): State<Arc<AppState>>,
    OptionalPipePerms(perms): OptionalPipePerms,
) -> Result<Json<SessionList>, Error> {
    // Session boundaries/audio presence are global metadata. Don't disclose
    // them to agents restricted to particular apps, content or time windows.
    if perms.as_ref().is_some_and(|p| p.has_data_restrictions()) {
        return Err(error(
            StatusCode::FORBIDDEN,
            "starred metadata requires unrestricted history access",
        ));
    }
    let cutoff = state.history_access.cutoff(Utc::now());
    let lower = query.start_time.unwrap_or(DateTime::<Utc>::UNIX_EPOCH);
    let start = cutoff.map_or(lower, |c| lower.max(c));
    let end = query
        .end_time
        .unwrap_or(Utc::now() + chrono::Duration::days(1));
    if start >= end {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "start_time must precede end_time",
        ));
    }

    try_import_from_db_bounded(&state.starred_intervals, &state.db).await;
    let cutoff_s = cutoff.map(stamp);
    let stored = if let Some(id) = query.id {
        state
            .starred_intervals
            .get(&id, cutoff_s.as_deref())
            .into_iter()
            .collect::<Vec<_>>()
    } else {
        state.starred_intervals.list(
            &stamp(start),
            &stamp(end),
            query.limit.unwrap_or(20).clamp(1, 100),
            query.offset.unwrap_or(0),
            cutoff_s.as_deref(),
        )
    };
    let audio_flags = intervals_have_audio_bounded(&state.db, &stored).await;
    Ok(Json(SessionList {
        data: stored
            .into_iter()
            .zip(audio_flags)
            .map(|(s, has_audio)| StarredSession::from_stored(s, has_audio))
            .collect(),
    }))
}

#[derive(OaSchema, Deserialize)]
pub(crate) struct SaveSession {
    pub id: String,
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    #[serde(default)]
    pub hd_requested: bool,
    /// 0 creates; updates must pass the last returned revision.
    #[serde(default)]
    pub revision: i64,
}

fn map_save_error(err: SaveStarredError) -> Error {
    match err {
        SaveStarredError::InvalidUuidOrRevision | SaveStarredError::InvalidRange => {
            error(StatusCode::BAD_REQUEST, err.message())
        }
        SaveStarredError::OutsideAccessibleHistory => error(StatusCode::FORBIDDEN, err.message()),
        SaveStarredError::HdUnavailable | SaveStarredError::Conflict => {
            error(StatusCode::CONFLICT, err.message())
        }
        SaveStarredError::Storage(ref cause) => {
            tracing::error!(error = %cause, "starred session storage failed");
            error(StatusCode::INTERNAL_SERVER_ERROR, err.message())
        }
    }
}

#[oasgen]
pub(crate) async fn save(
    State(state): State<Arc<AppState>>,
    OptionalPipePerms(perms): OptionalPipePerms,
    Json(request): Json<SaveSession>,
) -> Result<Json<StarredSession>, Error> {
    if perms.is_some() {
        return Err(error(
            StatusCode::FORBIDDEN,
            "agents may read starred sessions; marking requires a user action",
        ));
    }
    let now = Utc::now();
    let _write = state.starred_session_writes.lock().await;
    if request.revision > 0 && !state.starred_intervals.has_session(&request.id) {
        try_import_from_db_bounded(&state.starred_intervals, &state.db).await;
    }

    let outcome = state
        .starred_intervals
        .save_async(
            SaveStarredRequest {
                id: request.id.clone(),
                start: request.start,
                end: request.end,
                hd_requested: request.hd_requested,
                revision: request.revision,
            },
            now,
            state.history_access.cutoff(now),
            state.high_fps_controller.is_some(),
        )
        .await
        .map_err(map_save_error)?;

    if outcome.changed {
        state.starred_revision.fetch_add(1, Ordering::SeqCst);
        if let Some(controller) = &state.high_fps_controller {
            let remaining = (request.end - now).to_std().unwrap_or(Duration::ZERO);
            controller.set_starred_session(
                &request.id,
                if request.hd_requested {
                    remaining
                } else {
                    Duration::ZERO
                },
            );
        }
    }

    let synced = spawn_independent_db_sync(state.db.clone(), outcome.session.clone());
    let _ = tokio::time::timeout(DB_ENRICH_TIMEOUT, synced).await;
    let has_audio = intervals_have_audio_bounded(&state.db, std::slice::from_ref(&outcome.session))
        .await
        .into_iter()
        .next()
        .unwrap_or(false);

    Ok(Json(StarredSession::from_stored(
        outcome.session,
        has_audio,
    )))
}

#[cfg(test)]
mod tests {
    use super::*;
    use screenpipe_core::starred_intervals::validate_request;

    #[test]
    fn rejects_invalid_and_unbounded_sessions() {
        let now = Utc::now();
        let mut s = SaveStarredRequest {
            id: uuid::Uuid::new_v4().to_string(),
            start: now,
            end: now + chrono::Duration::minutes(15),
            hd_requested: false,
            revision: 0,
        };
        assert!(validate_request(&s, now).is_ok());
        s.end = now;
        assert!(validate_request(&s, now).is_err());
        s.end = now + chrono::Duration::hours(3);
        assert!(validate_request(&s, now).is_err());
    }
}
