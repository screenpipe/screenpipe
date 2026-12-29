// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Share permission-sensitive ScreenCaptureKit requests across displays.
//! The native callback owns admission: cancelling a timed-out Rust waiter
//! doesn't dismiss an outstanding macOS authorization sheet.

use anyhow::{anyhow, ensure, Result};
use cidre::{arc, sc};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tokio::sync::{oneshot, OwnedSemaphorePermit, Semaphore};

static ACCESS: Access = Access(Mutex::new(None));

// A lapsed grant can still pass both preflights. Only the topology watcher
// may retry after SCK explicitly rejects us, never the per-frame producers.
static NATIVE_DENIAL: AtomicBool = AtomicBool::new(false);

pub(crate) fn enumeration_result(granted: bool) {
    NATIVE_DENIAL.store(!granted, Ordering::Release);
}

fn observe_error(error: Option<&cidre::ns::Error>, grant: &Semaphore) {
    // SCStreamErrorUserDeclined
    if !grant.is_closed() && error.is_some_and(|e| e.code() == -3801) {
        enumeration_result(false);
    }
}

fn capture_allowed() -> Result<()> {
    ensure!(
        !NATIVE_DENIAL.load(Ordering::Acquire),
        "ScreenCaptureKit denied access; waiting for successful display enumeration"
    );
    Ok(())
}

struct Access(Mutex<Option<Arc<Semaphore>>>);

impl Access {
    // Retire the old grant on revocation. A callback from before the
    // revocation cannot release a newer request or strand a new grant.
    fn session(&self, granted: bool) -> Result<Arc<Semaphore>> {
        let mut current = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if !granted {
            if let Some(previous) = current.take() {
                previous.close();
            }
            anyhow::bail!("waiting for usable Screen Recording permission");
        }
        Ok(current
            .get_or_insert_with(|| Arc::new(Semaphore::new(1)))
            .clone())
    }
}

fn session() -> Result<Arc<Semaphore>> {
    ensure!(
        !screenpipe_config::screen_is_locked(),
        "display session locked"
    );
    ACCESS.session(screenpipe_core::permissions::screen_capture_preflight())
}

pub(crate) fn check() -> Result<()> {
    session()?;
    capture_allowed()
}

pub(crate) async fn enter() -> Result<OwnedSemaphorePermit> {
    let gate = session()?;
    if let Ok(permit) = gate.clone().try_acquire_owned() {
        return Ok(permit);
    }
    let permit = gate.acquire_owned().await?;
    // A queued operation may have crossed a lock or revocation.
    session()?;
    Ok(permit)
}

fn completion<T>(
    permit: OwnedSemaphorePermit,
) -> (impl FnMut(Result<T>), oneshot::Receiver<Result<T>>) {
    let (tx, rx) = oneshot::channel();
    let mut pending = Some((permit, tx));
    (
        move |result| {
            if let Some((permit, tx)) = pending.take() {
                drop(permit);
                let _ = tx.send(result);
            }
        },
        rx,
    )
}

pub(crate) async fn content() -> Result<arc::R<sc::ShareableContent>> {
    let permit = enter().await?;
    capture_allowed()?;
    let grant = permit.semaphore().clone();
    let (mut complete, rx) = completion(permit);
    sc::ShareableContent::current_with_ch(move |content, error| {
        observe_error(error, &grant);
        complete(
            content
                .map(|c| c.retained())
                .ok_or_else(|| anyhow!("SCShareableContent: {error:?}")),
        );
    });
    rx.await?
}

pub(crate) async fn start(stream: &sc::Stream) -> Result<()> {
    let permit = enter().await?;
    capture_allowed()?;
    let grant = permit.semaphore().clone();
    let (mut complete, rx) = completion(permit);
    stream.start_with_ch(move |error| {
        observe_error(error, &grant);
        complete(match error {
            None => Ok(()),
            Some(e) => Err(anyhow!("SCStream: {e:?}")),
        });
    });
    rx.await?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stale_positive_preflight_cannot_override_native_denial() {
        enumeration_result(false);
        assert!(capture_allowed().is_err());
        enumeration_result(true);
        assert!(capture_allowed().is_ok());
    }

    #[tokio::test]
    async fn timeout_does_not_admit_another_request_before_native_completion() {
        let access = Arc::new(Semaphore::new(1));
        let (mut complete, rx) = completion(access.clone().acquire_owned().await.unwrap());
        drop(rx);
        assert!(access.try_acquire().is_err());
        complete(Ok(()));
        assert!(access.try_acquire().is_ok());
    }

    #[tokio::test]
    async fn revocation_blocks_retries_and_grant_resumes_despite_a_late_callback() {
        let gate = Access(Mutex::new(None));
        let old = gate.session(true).unwrap();
        let (mut late, rx) = completion(old.clone().acquire_owned().await.unwrap());
        drop(rx);
        for _ in 0..3 {
            assert!(gate.session(false).is_err());
        }
        assert!(old.is_closed());
        let new = gate.session(true).unwrap();
        let (mut finish, rx) = completion(new.clone().acquire_owned().await.unwrap());
        late(Ok(()));
        assert!(gate.session(true).unwrap().try_acquire().is_err());
        finish(Ok(42));
        assert_eq!(rx.await.unwrap().unwrap(), 42);
        assert!(new.try_acquire().is_ok());
    }
}
