// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

// Compile the actual desktop launch helpers without building the desktop app.
#[path = "../../../crates/screenpipe-core/src/no_window.rs"]
mod no_window;

fn main() {
    use std::os::windows::process::CommandExt;
    // Force a new console for the positive control even on a headless runner.
    let control = std::process::Command::new("bun")
        .creation_flags(0x10)
        .args(["probe.ts", "control"])
        .output()
        .unwrap();
    assert!(control.status.success(), "{control:?}");
    let sync = no_window::no_window_command("bun")
        .args(["probe.ts", "direct"])
        .output()
        .unwrap();
    assert!(sync.status.success(), "{sync:?}");
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let nested = runtime.block_on(async {
        no_window::no_window_command_async("bun")
            .args(["probe.ts", "nested"])
            .output()
            .await
            .unwrap()
    });
    assert!(nested.status.success(), "{nested:?}");
}
