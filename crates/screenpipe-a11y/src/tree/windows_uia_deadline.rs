// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Tracks time inside synchronous tree provider calls, independently of the
//! walker's scheduling and of the COM thread's ability to make progress.

use parking_lot::Mutex;
use std::collections::HashMap;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::watch;

#[derive(Debug, Clone)]
struct ProviderCall {
    executable: Arc<str>,
    operation: &'static str,
    started: Instant,
    timeout: Duration,
}

const INITIAL_COOLDOWN: Duration = Duration::from_secs(30);
const MAX_COOLDOWN: Duration = Duration::from_secs(300);

fn cooldown_for(consecutive_timeouts: u32) -> Duration {
    let shift = consecutive_timeouts.saturating_sub(1).min(4);
    INITIAL_COOLDOWN
        .saturating_mul(1u32 << shift)
        .min(MAX_COOLDOWN)
}

#[derive(Debug, Clone)]
enum ProviderState {
    InFlight {
        call: ProviderCall,
        consecutive_timeouts: u32,
        timed_out: bool,
    },
    /// A probe walk is in progress after a prior cooldown expired. Keep the
    /// prior timeout count across fast sub-calls within the same walk so a
    /// subsequent slow call in that walk still escalates exponential backoff.
    Probing { consecutive_timeouts: u32 },
    Cooldown {
        until: Instant,
        consecutive_timeouts: u32,
    },
}

#[derive(Default)]
struct Providers {
    // Fast providers leave no entry once their call returns. An in-flight
    // entry excludes another recorder worker from calling that provider, and a
    // timed-out provider enters exponential backoff cooldown instead of being
    // permanently suppressed for the rest of the process lifetime.
    calls: HashMap<Arc<str>, ProviderState>,
}

impl Providers {
    fn begin(&mut self, call: ProviderCall) -> bool {
        match self.calls.get(&call.executable) {
            None => {
                self.calls.insert(
                    call.executable.clone(),
                    ProviderState::InFlight {
                        call,
                        consecutive_timeouts: 0,
                        timed_out: false,
                    },
                );
                true
            }
            Some(ProviderState::InFlight { .. }) => {
                self.is_slow(&call.executable, call.started);
                false
            }
            Some(ProviderState::Probing {
                consecutive_timeouts,
            }) => {
                let prior_timeouts = *consecutive_timeouts;
                self.calls.insert(
                    call.executable.clone(),
                    ProviderState::InFlight {
                        call,
                        consecutive_timeouts: prior_timeouts,
                        timed_out: false,
                    },
                );
                true
            }
            Some(ProviderState::Cooldown {
                until,
                consecutive_timeouts,
            }) => {
                if call.started < *until {
                    return false;
                }
                let prior_timeouts = *consecutive_timeouts;
                self.calls.insert(
                    call.executable.clone(),
                    ProviderState::InFlight {
                        call,
                        consecutive_timeouts: prior_timeouts,
                        timed_out: false,
                    },
                );
                true
            }
        }
    }

    fn is_slow(&mut self, executable: &str, now: Instant) -> bool {
        let Some(state) = self.calls.get_mut(executable) else {
            return false;
        };
        match state {
            ProviderState::Probing { .. } => false,
            ProviderState::Cooldown { until, .. } => now < *until,
            ProviderState::InFlight {
                call,
                consecutive_timeouts,
                timed_out,
            } => {
                if *timed_out {
                    return true;
                }
                let elapsed = now.saturating_duration_since(call.started);
                if elapsed < call.timeout {
                    return false;
                }
                crate::capture_diagnostics::report_slow_uia_provider(
                    call.operation,
                    elapsed,
                    call.timeout,
                );
                *timed_out = true;
                *consecutive_timeouts = consecutive_timeouts.saturating_add(1);
                true
            }
        }
    }

    fn finish(&mut self, executable: &str, now: Instant) {
        if !self.is_slow(executable, now) {
            let prior_timeouts = match self.calls.get(executable) {
                Some(ProviderState::InFlight {
                    consecutive_timeouts,
                    ..
                }) => *consecutive_timeouts,
                _ => 0,
            };
            if prior_timeouts == 0 {
                self.calls.remove(executable);
            } else if let Some(state) = self.calls.get_mut(executable) {
                *state = ProviderState::Probing {
                    consecutive_timeouts: prior_timeouts,
                };
            }
            return;
        }
        if let Some(state) = self.calls.get_mut(executable) {
            if let ProviderState::InFlight {
                consecutive_timeouts,
                ..
            } = state
            {
                let timeouts = (*consecutive_timeouts).max(1);
                *state = ProviderState::Cooldown {
                    until: now + cooldown_for(timeouts),
                    consecutive_timeouts: timeouts,
                };
            }
        }
    }

    /// Reset exponential backoff only once a full probe walk succeeds without
    /// hitting a slow UIA provider call.
    fn clear_backoff(&mut self, executable: &str) {
        if matches!(
            self.calls.get(executable),
            Some(ProviderState::Probing { .. })
        ) {
            self.calls.remove(executable);
        }
    }
}

fn providers() -> &'static Mutex<Providers> {
    static PROVIDERS: OnceLock<Mutex<Providers>> = OnceLock::new();
    PROVIDERS.get_or_init(Mutex::default)
}

pub(crate) fn is_tree_suppressed(executable: &str) -> bool {
    providers().lock().is_slow(executable, Instant::now())
}

/// Allows the async tree worker watchdog to observe the call on its COM thread.
#[derive(Clone, Debug)]
pub struct WindowsUiaCallWatch(watch::Sender<Option<ProviderCall>>);

impl Default for WindowsUiaCallWatch {
    fn default() -> Self {
        Self(watch::channel(None).0)
    }
}

impl WindowsUiaCallWatch {
    pub async fn wait_until_slow(&self) {
        let mut receiver = self.0.subscribe();
        loop {
            let call = receiver.borrow_and_update().clone();
            if let Some(call) = call {
                tokio::select! {
                    _ = receiver.changed() => continue,
                    _ = tokio::time::sleep(call.timeout.saturating_sub(call.started.elapsed())) => {
                        if is_tree_suppressed(&call.executable) {
                            return;
                        }
                    }
                }
            }
            // Wait for the next operation if this one returned on time.
            let _ = receiver.changed().await;
        }
    }
}

pub(crate) struct UiaTreeRequests<'a> {
    pub(crate) executable: Option<Arc<str>>,
    pub(crate) timeout: Duration,
    pub(crate) watch: Option<&'a WindowsUiaCallWatch>,
}

impl UiaTreeRequests<'_> {
    pub(crate) fn is_slow(&self) -> bool {
        self.executable.as_deref().is_some_and(is_tree_suppressed)
    }

    pub(crate) fn mark_walk_succeeded(&self) {
        if let Some(executable) = self.executable.as_deref() {
            providers().lock().clear_backoff(executable);
        }
    }

    pub(crate) fn call<T>(
        &self,
        operation: &'static str,
        request: impl FnOnce() -> T,
    ) -> Option<T> {
        let Some(executable) = self.executable.as_ref() else {
            return Some(request());
        };
        let call = {
            let mut providers = providers().lock();
            let call = ProviderCall {
                executable: executable.clone(),
                operation,
                started: Instant::now(),
                timeout: self.timeout,
            };
            if !providers.begin(call.clone()) {
                return None;
            }
            call
        };
        let guard = InFlightCall {
            executable,
            watch: self.watch,
        };
        if let Some(watch) = self.watch {
            watch.0.send_replace(Some(call));
        }
        let result = request();
        drop(guard);
        Some(result)
    }
}

struct InFlightCall<'a> {
    executable: &'a str,
    watch: Option<&'a WindowsUiaCallWatch>,
}

impl Drop for InFlightCall<'_> {
    fn drop(&mut self) {
        providers().lock().finish(self.executable, Instant::now());
        if let Some(watch) = self.watch {
            watch.0.send_replace(None);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deadline_enters_cooldown_and_recovers_after_transient_stall() {
        let started = Instant::now();
        let timeout = Duration::from_millis(20);
        let make_call = |at: Instant| ProviderCall {
            executable: Arc::from("excel.exe"),
            operation: "root",
            started: at,
            timeout,
        };
        let mut providers = Providers::default();

        // Fast call completes within budget and leaves no suppression.
        assert!(providers.begin(make_call(started)));
        assert!(!providers.is_slow("excel.exe", started + timeout - Duration::from_nanos(1)));
        providers.finish("excel.exe", started + timeout - Duration::from_nanos(1));

        // Slow call exceeds budget -> suppressed while in flight and during initial cooldown.
        assert!(providers.begin(make_call(started)));
        assert!(providers.is_slow("excel.exe", started + timeout));
        let finished_at = started + timeout * 2;
        providers.finish("excel.exe", finished_at);

        // Suppressed during the 30s initial cooldown; unrelated app unaffected.
        assert!(providers.is_slow(
            "excel.exe",
            finished_at + INITIAL_COOLDOWN - Duration::from_millis(1)
        ));
        assert!(!providers.begin(make_call(
            finished_at + INITIAL_COOLDOWN - Duration::from_millis(1)
        )));
        assert!(!providers.is_slow("notepad.exe", finished_at));
        assert!(!Providers::default().is_slow("excel.exe", finished_at));

        // Once cooldown expires, one probe retry is allowed; fast completion of
        // the full walk clears backoff.
        let retry_at = finished_at + INITIAL_COOLDOWN;
        assert!(!providers.is_slow("excel.exe", retry_at));
        assert!(providers.begin(make_call(retry_at)));
        providers.finish("excel.exe", retry_at + Duration::from_millis(5));
        providers.clear_backoff("excel.exe");
        assert!(!providers.is_slow("excel.exe", retry_at + Duration::from_millis(6)));
        assert!(providers.begin(make_call(retry_at + Duration::from_millis(6))));
    }

    #[test]
    fn repeated_timeouts_back_off_exponentially_up_to_cap_across_multi_call_walks() {
        let mut now = Instant::now();
        let timeout = Duration::from_millis(20);
        let mut providers = Providers::default();

        let expected = [
            Duration::from_secs(30),
            Duration::from_secs(60),
            Duration::from_secs(120),
            Duration::from_secs(240),
            MAX_COOLDOWN,
            MAX_COOLDOWN,
        ];

        for expected_cooldown in expected {
            // Simulate a real multi-call UIA walk: ElementFromHandleBuildCache
            // returns fast (<timeout), then BuildUpdatedCache stalls (>timeout).
            // The fast first sub-call must NOT reset consecutive_timeouts.
            assert!(providers.begin(ProviderCall {
                executable: Arc::from("msedge.exe"),
                operation: "ElementFromHandleBuildCache_retained_root",
                started: now,
                timeout,
            }));
            now += Duration::from_millis(2);
            providers.finish("msedge.exe", now);
            assert!(!providers.is_slow("msedge.exe", now));

            assert!(providers.begin(ProviderCall {
                executable: Arc::from("msedge.exe"),
                operation: "BuildUpdatedCache",
                started: now,
                timeout,
            }));
            let finish_at = now + timeout * 2;
            providers.finish("msedge.exe", finish_at);

            assert!(
                providers.is_slow(
                    "msedge.exe",
                    finish_at + expected_cooldown - Duration::from_millis(1)
                ),
                "expected suppression throughout {expected_cooldown:?} cooldown"
            );
            now = finish_at + expected_cooldown;
            assert!(
                !providers.is_slow("msedge.exe", now),
                "expected retry eligibility after {expected_cooldown:?} cooldown"
            );
        }

        // Once a full multi-call probe walk succeeds and calls clear_backoff,
        // a later stall resets back to the initial 30s cooldown.
        assert!(providers.begin(ProviderCall {
            executable: Arc::from("msedge.exe"),
            operation: "ElementFromHandleBuildCache_retained_root",
            started: now,
            timeout,
        }));
        now += Duration::from_millis(2);
        providers.finish("msedge.exe", now);
        providers.clear_backoff("msedge.exe");

        assert!(providers.begin(ProviderCall {
            executable: Arc::from("msedge.exe"),
            operation: "BuildUpdatedCache",
            started: now,
            timeout,
        }));
        let finish_at = now + timeout * 2;
        providers.finish("msedge.exe", finish_at);
        assert!(providers.is_slow(
            "msedge.exe",
            finish_at + INITIAL_COOLDOWN - Duration::from_millis(1)
        ));
        assert!(!providers.is_slow("msedge.exe", finish_at + INITIAL_COOLDOWN));
    }

    #[test]
    fn mark_walk_succeeded_clears_probing_state_via_requests_handle() {
        let requests = UiaTreeRequests {
            executable: Some(Arc::from("probe-recovery-handle-test.exe")),
            timeout: Duration::from_millis(20),
            watch: None,
        };
        assert_eq!(requests.call("fast_op", || 42), Some(42));
        requests.mark_walk_succeeded();
        assert!(!requests.is_slow());
    }

    #[tokio::test]
    async fn watchdog_latches_before_the_provider_returns() {
        let watch = WindowsUiaCallWatch::default();
        let worker_watch = watch.clone();
        let executable: Arc<str> = Arc::from("watchdog-blocked-test.exe");
        let worker_executable = executable.clone();
        let (release, blocked) = std::sync::mpsc::channel();
        let worker = std::thread::spawn(move || {
            let requests = UiaTreeRequests {
                executable: Some(worker_executable),
                timeout: Duration::from_millis(20),
                watch: Some(&worker_watch),
            };
            requests.call("root", || blocked.recv().unwrap());
            assert!(requests.is_slow());
            assert!(requests
                .call("first child", || panic!("provider retried"))
                .is_none());
        });

        tokio::time::timeout(Duration::from_secs(2), watch.wait_until_slow())
            .await
            .unwrap();
        assert!(!worker.is_finished());
        let replacement = UiaTreeRequests {
            executable: Some(executable),
            timeout: Duration::from_millis(20),
            watch: None,
        };
        assert!(replacement
            .call("root", || panic!("replacement retried"))
            .is_none());
        release.send(()).unwrap();
        worker.join().unwrap();
    }
}
