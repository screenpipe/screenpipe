// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
use std::{
    ffi::{c_char, CString},
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::WebviewWindow;

static BUSY: AtomicBool = AtomicBool::new(false);
extern "C" {
    fn sp_assistant_panel(op: i32, x: i32, y: i32, text: *const c_char) -> i32;
}

pub(super) struct Pill(WebviewWindow);
impl Pill {
    pub fn reserve(source: WebviewWindow) -> Option<Self> {
        BUSY.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self(source))
    }
    pub fn available_monitors(&self) -> tauri::Result<Vec<tauri::Monitor>> {
        self.0.available_monitors()
    }
    pub fn is_visible(&self) -> tauri::Result<bool> {
        Ok(self.command(6, 0, 0))
    }
    pub fn command(&self, op: i32, x: i32, y: i32) -> bool {
        // Swift marshals each operation to the main thread synchronously.
        unsafe { sp_assistant_panel(op, x, y, std::ptr::null()) != 0 }
    }
    pub fn status(&self, msg: &str) -> bool {
        let Ok(text) = CString::new(msg) else {
            return false;
        };
        unsafe { sp_assistant_panel(4, 0, 0, text.as_ptr()) != 0 }
    }
}
impl Drop for Pill {
    fn drop(&mut self) {
        self.command(5, 0, 0);
        BUSY.store(false, Ordering::Release);
    }
}
