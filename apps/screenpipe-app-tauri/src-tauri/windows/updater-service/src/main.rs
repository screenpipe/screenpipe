// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

#[cfg(windows)]
fn main() -> std::process::ExitCode {
    match screenpipe_updater::platform::run_updater_command() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("screenpipe-updater: {error}");
            std::process::ExitCode::FAILURE
        }
    }
}

#[cfg(not(windows))]
fn main() -> std::process::ExitCode {
    eprintln!("screenpipe-updater is only supported on Windows");
    std::process::ExitCode::FAILURE
}
