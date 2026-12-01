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

#[derive(Default)]
struct Providers {
    // Fast providers leave no entry once their call returns. An in-flight
    // entry also excludes another recorder worker from calling that provider.
    calls: HashMap<Arc<str>, Option<ProviderCall>>,
}

impl Providers {
    fn begin(&mut self, call: ProviderCall) -> bool {
        if self.calls.contains_key(&call.executable) {
            self.is_slow(&call.executable, call.started);
            return false;
        }
        self.calls.insert(call.executable.clone(), Some(call));
        true
    }

    fn is_slow(&mut self, executable: &str, now: Instant) -> bool {
        let Some(active) = self.calls.get_mut(executable) else {
            return false;
        };
        let Some(call) = active else {
            return true;
        };
        let elapsed = now.saturating_duration_since(call.started);
        if elapsed < call.timeout {
            return false;
        }
        crate::capture_diagnostics::report_slow_uia_provider(call.operation, elapsed, call.timeout);
        *active = None;
        true
    }

    fn finish(&mut self, executable: &str, now: Instant) {
        if !self.is_slow(executable, now) {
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
    fn deadline_is_measured_per_call_and_sticks_for_the_run() {
        let started = Instant::now();
        let timeout = Duration::from_millis(20);
        let call = ProviderCall {
            executable: Arc::from("excel.exe"),
            operation: "root",
            started,
            timeout,
        };
        let mut providers = Providers::default();

        assert!(providers.begin(call.clone()));
        assert!(!providers.is_slow("excel.exe", started + timeout - Duration::from_nanos(1)));
        providers.finish("excel.exe", started + timeout - Duration::from_nanos(1));
        assert!(providers.begin(call.clone()));
        assert!(providers.is_slow("excel.exe", started + timeout));
        providers.finish("excel.exe", started + timeout * 2);
        assert!(!providers.begin(call));
        assert!(!providers.is_slow("notepad.exe", started + timeout * 2));
        assert!(!Providers::default().is_slow("excel.exe", started + timeout * 2));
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
