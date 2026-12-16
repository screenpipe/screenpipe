// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! CoreGraphics titles omit Chrome's profile. Join each surface to its own
//! accessibility window, never to the frontmost tab or a same-title window.
//! Only keep profile labels, never browsing titles. No AX IPC on capture threads.

use crate::window_pattern::chrome_profile;
use accessibility::{AXUIElement, AXUIElementAttributes};
use core_foundation::base::TCFType;
use std::collections::HashMap;
use std::sync::{mpsc, Arc, OnceLock, RwLock};
use std::time::{Duration, Instant};

struct Snapshot {
    pid: i32,
    when: Instant,
    labels: HashMap<u32, Arc<str>>,
}

static SNAPSHOT: RwLock<Option<Snapshot>> = RwLock::new(None);
static REFRESH: OnceLock<mpsc::SyncSender<i32>> = OnceLock::new();

fn read_labels(pid: i32) -> Option<HashMap<u32, Arc<str>>> {
    extern "C" {
        fn _AXUIElementGetWindow(element: *const std::ffi::c_void, id: *mut u32) -> i32;
    }
    let app = AXUIElement::application(pid);
    app.set_messaging_timeout(0.15).ok()?;
    let windows = app.windows().ok()?;
    let mut labels = HashMap::new();
    for window in windows.iter() {
        let mut id = 0;
        // SAFETY: the AX array owns the element and id is writable for this call.
        if unsafe { _AXUIElementGetWindow(window.as_CFTypeRef(), &mut id) } != 0 || id == 0 {
            continue;
        }
        let Ok(title) = window.title() else { continue };
        if let Some(name) = chrome_profile(&title.to_string().to_lowercase()) {
            labels.insert(id, Arc::from(name));
        }
    }
    Some(labels)
}

fn start_worker() -> mpsc::SyncSender<i32> {
    let (tx, rx) = mpsc::sync_channel(1);
    let _ = std::thread::Builder::new()
        .name("chrome-profiles".into())
        .spawn(move || {
            while let Ok(pid) = rx.recv() {
                let when = Instant::now();
                let labels = read_labels(pid).unwrap_or_default();
                if let Ok(mut snapshot) = SNAPSHOT.write() {
                    *snapshot = Some(Snapshot { pid, when, labels });
                }
            }
        });
    tx
}

/// A new window, contention, or stale data always withholds the surface.
/// Chrome profiles belong to a window for its lifetime, across tab switches.
pub fn label(pid: i32, id: u32) -> Option<Arc<str>> {
    if pid <= 0 || id == 0 {
        return None;
    }
    let snapshot = SNAPSHOT.try_read().ok()?;
    let current = snapshot.as_ref().filter(|s| s.pid == pid);
    if current.is_none_or(|s| s.when.elapsed() >= Duration::from_secs(1)) {
        let _ = REFRESH.get_or_init(start_worker).try_send(pid);
    }
    current?.lookup(id)
}

impl Snapshot {
    fn lookup(&self, id: u32) -> Option<Arc<str>> {
        if self.when.elapsed() >= Duration::from_secs(2) {
            return None;
        }
        self.labels.get(&id).cloned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn chrome_profile_is_bound_to_the_window_and_expires() {
        let mut snapshot = Snapshot {
            pid: 1,
            when: Instant::now(),
            labels: HashMap::from([(1, Arc::from("work")), (2, Arc::from("home"))]),
        };
        assert_eq!(snapshot.lookup(1).as_deref(), Some("work"));
        assert_eq!(snapshot.lookup(2).as_deref(), Some("home"));
        assert!(snapshot.lookup(3).is_none());
        snapshot.when -= Duration::from_secs(3);
        assert!(snapshot.lookup(1).is_none());
    }
}
