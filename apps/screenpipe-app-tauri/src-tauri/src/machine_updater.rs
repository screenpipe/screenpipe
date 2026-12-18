// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Client-side handoff to the dormant `ScreenpipeUpdater` (`OnDemand`) Windows
//! service installed only for machine-wide (`%ProgramFiles%`) installations.
//!
//! Kept strictly separate from `enterprise_persistence`: `ScreenpipeUpdater`
//! never supervises or auto-launches the app and stays `SERVICE_STOPPED` except
//! during the ~10–15s window when applying a verified update.

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub const SERVICE_NAME: &str = "ScreenpipeUpdater";
const STAGED_METADATA: &str = "staged.json";
const REQUEST_METADATA: &str = "request.json";
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
const PACKAGE_FILENAME: &str = "screenpipe-machine-update.exe";
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
const SIGNATURE_FILENAME: &str = "screenpipe-machine-update.exe.sig";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
struct MachineUpdateRequest {
    version: String,
    package: String,
    signature: String,
    relaunch: bool,
}

#[cfg(target_os = "windows")]
pub fn installed() -> bool {
    // Persistent Enterprise owns its own package lifecycle; never mix the two.
    if crate::enterprise_persistence::installed() {
        return false;
    }
    let (Some(program_data), Some(program_files), Ok(current_exe)) = (
        std::env::var_os("ProgramData"),
        std::env::var_os("ProgramFiles"),
        std::env::current_exe(),
    ) else {
        return false;
    };
    let marker = Path::new(&program_data)
        .join("screenpipe")
        .join("updater")
        .join("enabled");
    windows_install_matches(&marker, &current_exe, Path::new(&program_files))
        && scm::service_exists(SERVICE_NAME)
}

#[cfg(not(target_os = "windows"))]
pub fn installed() -> bool {
    false
}

fn update_dir() -> PathBuf {
    screenpipe_core::paths::default_screenpipe_data_dir().join("machine-update")
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn verify_signature_with_key(package: &[u8], signature: &[u8], key: &str) -> Result<(), String> {
    let public_key = base64::engine::general_purpose::STANDARD
        .decode(key)
        .map_err(|error| format!("invalid embedded updater public key: {error}"))?;
    let public_key = std::str::from_utf8(&public_key)
        .map_err(|error| format!("embedded updater public key is not UTF-8: {error}"))?;
    let public_key = minisign_verify::PublicKey::decode(public_key)
        .map_err(|error| format!("invalid embedded updater public key: {error}"))?;
    let signature = std::str::from_utf8(signature)
        .map_err(|error| format!("machine update signature is not UTF-8: {error}"))?;
    let signature = base64::engine::general_purpose::STANDARD
        .decode(signature.trim())
        .map_err(|error| format!("invalid machine update signature encoding: {error}"))?;
    let signature = std::str::from_utf8(&signature)
        .map_err(|error| format!("machine update signature is not UTF-8: {error}"))?;
    let signature = minisign_verify::Signature::decode(signature)
        .map_err(|error| format!("invalid machine update signature: {error}"))?;
    public_key
        .verify(package, &signature, false)
        .map_err(|error| format!("machine update signature verification failed: {error}"))
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "machine update path has no parent".to_string())?;
    std::fs::create_dir_all(parent)
        .map_err(|error| format!("could not create machine update directory: {error}"))?;
    #[cfg(unix)]
    std::fs::set_permissions(parent, std::os::unix::fs::PermissionsExt::from_mode(0o700))
        .map_err(|error| format!("could not protect machine update directory: {error}"))?;
    let temporary = path.with_extension("tmp");
    let mut file = std::fs::File::create(&temporary)
        .map_err(|error| format!("could not create machine update file: {error}"))?;
    file.write_all(bytes)
        .and_then(|()| file.sync_all())
        .map_err(|error| format!("could not persist machine update file: {error}"))?;
    std::fs::rename(&temporary, path)
        .map_err(|error| format!("could not commit machine update file: {error}"))
}

#[cfg(target_os = "windows")]
pub async fn stage_update<C>(
    app: &tauri::AppHandle,
    update: &tauri_plugin_updater::Update,
    on_chunk: C,
) -> Result<(), tauri_plugin_updater::Error>
where
    C: FnMut(usize, Option<u64>),
{
    let package = update.download(on_chunk, || {}).await?;
    let signature = update.signature.as_bytes();
    let public_key = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|config| config.get("pubkey"))
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| {
            tauri_plugin_updater::Error::Io(std::io::Error::other(
                "embedded updater public key is missing",
            ))
        })?;
    verify_signature_with_key(&package, signature, public_key)
        .map_err(|error| tauri_plugin_updater::Error::Io(std::io::Error::other(error)))?;

    let staged_bytes = {
        let request = MachineUpdateRequest {
            version: update.version.clone(),
            package: PACKAGE_FILENAME.to_string(),
            signature: SIGNATURE_FILENAME.to_string(),
            relaunch: true,
        };
        serde_json::to_vec(&request)
            .map_err(|error| tauri_plugin_updater::Error::Io(std::io::Error::other(error)))?
    };

    let sig_vec = signature.to_vec();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let directory = update_dir();
        write_atomic(&directory.join(PACKAGE_FILENAME), &package)?;
        write_atomic(&directory.join(SIGNATURE_FILENAME), &sig_vec)?;
        write_atomic(&directory.join(STAGED_METADATA), &staged_bytes)
    })
    .await
    .map_err(|join_err| {
        tauri_plugin_updater::Error::Io(std::io::Error::other(format!(
            "machine update stage task panicked: {join_err}"
        )))
    })?
    .map_err(|error| tauri_plugin_updater::Error::Io(std::io::Error::other(error)))
}

pub fn staged_version() -> Option<String> {
    let bytes = std::fs::read(update_dir().join(STAGED_METADATA)).ok()?;
    serde_json::from_slice::<MachineUpdateRequest>(&bytes)
        .ok()
        .map(|request| request.version)
}

/// Commit `request.json` and wake the dormant `ScreenpipeUpdater` service via
/// `StartServiceW`. If waking the service fails, `request.json` is retracted so
/// the caller can recover without stranding a pending request.
pub fn request_staged_update_and_wake() -> Result<Option<String>, String> {
    let directory = update_dir();
    let bytes = match std::fs::read(directory.join(STAGED_METADATA)) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("could not read staged machine update: {error}")),
    };
    let mut request: MachineUpdateRequest = serde_json::from_slice(&bytes)
        .map_err(|error| format!("invalid staged machine update: {error}"))?;
    if !directory.join(&request.package).is_file() || !directory.join(&request.signature).is_file()
    {
        return Err("staged machine update payload is incomplete".to_string());
    }
    request.relaunch = true;
    let request_path = directory.join(REQUEST_METADATA);
    let committed = serde_json::to_vec(&request).map_err(|error| error.to_string())?;
    write_atomic(&request_path, &committed)?;

    #[cfg(target_os = "windows")]
    if let Err(error) = scm::wake_service(SERVICE_NAME) {
        let _ = std::fs::remove_file(&request_path);
        return Err(error);
    }

    Ok(Some(request.version))
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn windows_install_matches(marker: &Path, current_exe: &Path, program_files: &Path) -> bool {
    let Ok(expected) = std::fs::read_to_string(marker) else {
        return false;
    };
    let Ok(expected) = std::fs::canonicalize(expected.trim()) else {
        return false;
    };
    let Ok(current_exe) = std::fs::canonicalize(current_exe) else {
        return false;
    };
    let Ok(program_files) = std::fs::canonicalize(program_files) else {
        return false;
    };
    path_eq(&expected, &current_exe) && is_path_within(&current_exe, &program_files)
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn path_eq(left: &Path, right: &Path) -> bool {
    left.to_string_lossy()
        .eq_ignore_ascii_case(&right.to_string_lossy())
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn is_path_within(path: &Path, root: &Path) -> bool {
    let path = path.to_string_lossy().replace('/', "\\");
    let root = root
        .to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_string();
    path.eq_ignore_ascii_case(&root)
        || path
            .get(..root.len())
            .is_some_and(|prefix| prefix.eq_ignore_ascii_case(&root))
            && path.as_bytes().get(root.len()) == Some(&b'\\')
}

#[cfg(target_os = "windows")]
mod scm {
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    type ScHandle = *mut c_void;
    const SC_MANAGER_CONNECT: u32 = 0x0001;
    const SERVICE_QUERY_CONFIG: u32 = 0x0001;
    const SERVICE_QUERY_STATUS: u32 = 0x0004;
    const SERVICE_START: u32 = 0x0010;
    const SERVICE_DEMAND_START: u32 = 0x0000_0003;
    const ERROR_INSUFFICIENT_BUFFER: i32 = 122;
    const ERROR_SERVICE_ALREADY_RUNNING: i32 = 1056;

    #[repr(C)]
    struct QueryServiceConfigW {
        dw_service_type: u32,
        dw_start_type: u32,
        dw_error_control: u32,
        lp_binary_path_name: *mut u16,
        lp_load_order_group: *mut u16,
        dw_tag_id: u32,
        lp_dependencies: *mut u16,
        lp_service_start_name: *mut u16,
        lp_display_name: *mut u16,
    }

    #[link(name = "advapi32")]
    extern "system" {
        fn OpenSCManagerW(
            machine: *const u16,
            database: *const u16,
            desired_access: u32,
        ) -> ScHandle;
        fn OpenServiceW(scm: ScHandle, service_name: *const u16, desired_access: u32) -> ScHandle;
        fn QueryServiceConfigW(
            service: ScHandle,
            service_config: *mut QueryServiceConfigW,
            buf_size: u32,
            bytes_needed: *mut u32,
        ) -> i32;
        fn StartServiceW(
            service: ScHandle,
            num_service_args: u32,
            service_arg_vectors: *const *const u16,
        ) -> i32;
        fn CloseServiceHandle(handle: ScHandle) -> i32;
    }

    struct ScmGuard(ScHandle);
    impl Drop for ScmGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = CloseServiceHandle(self.0);
                }
            }
        }
    }

    fn wide_nul(name: &str) -> Vec<u16> {
        OsStr::new(name).encode_wide().chain(Some(0)).collect()
    }

    /// Returns true only when `name` exists in SCM AND its configured start
    /// type is `SERVICE_DEMAND_START` (`OnDemand`).
    pub fn service_exists(name: &str) -> bool {
        let scm = ScmGuard(unsafe { OpenSCManagerW(ptr::null(), ptr::null(), SC_MANAGER_CONNECT) });
        if scm.0.is_null() {
            return false;
        }
        let wide = wide_nul(name);
        let svc = ScmGuard(unsafe {
            OpenServiceW(
                scm.0,
                wide.as_ptr(),
                SERVICE_QUERY_STATUS | SERVICE_QUERY_CONFIG,
            )
        });
        if svc.0.is_null() {
            return false;
        }
        let mut needed = 0u32;
        let _ = unsafe { QueryServiceConfigW(svc.0, ptr::null_mut(), 0, &mut needed) };
        if std::io::Error::last_os_error().raw_os_error() != Some(ERROR_INSUFFICIENT_BUFFER)
            || needed == 0
        {
            return false;
        }
        let mut buf = vec![0u8; needed as usize];
        if unsafe {
            QueryServiceConfigW(
                svc.0,
                buf.as_mut_ptr().cast::<QueryServiceConfigW>(),
                needed,
                &mut needed,
            )
        } == 0
        {
            return false;
        }
        let cfg = unsafe { &*buf.as_ptr().cast::<QueryServiceConfigW>() };
        cfg.dw_start_type == SERVICE_DEMAND_START
    }

    pub fn wake_service(name: &str) -> Result<(), String> {
        let scm = ScmGuard(unsafe { OpenSCManagerW(ptr::null(), ptr::null(), SC_MANAGER_CONNECT) });
        if scm.0.is_null() {
            return Err(format!(
                "could not connect to Windows Service Control Manager: {}",
                std::io::Error::last_os_error()
            ));
        }
        let wide = wide_nul(name);
        let svc = ScmGuard(unsafe { OpenServiceW(scm.0, wide.as_ptr(), SERVICE_START) });
        if svc.0.is_null() {
            return Err(format!(
                "could not open {name} for start: {}",
                std::io::Error::last_os_error()
            ));
        }
        if unsafe { StartServiceW(svc.0, 0, ptr::null()) } != 0 {
            return Ok(());
        }
        let err = std::io::Error::last_os_error();
        if err.raw_os_error() == Some(ERROR_SERVICE_ALREADY_RUNNING) {
            return Ok(());
        }
        Err(format!("could not start {name}: {err}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verifies_signature_and_rejects_tampered_package() {
        let key = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEU3QkEzM0U1OTQzQTQyMEYKUldRUFFqcVU1VE82NTVVcVp0TDQ4Skg1cGR1dnJHRFZ4QkFxWXpKc2FwVGpNanVteWFDTE5oekoK";
        let signature = b"dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVRUFFqcVU1VE82NTdMRk5lZDJ2eUZONHkyZ2p2Q2s3V2tWYXdteVZQTDlOMzNJWGFRWnNaVk5Eck9HNlVaR214K1pENjY4YnRSc0plMk5sdmY5VS8yQ1JSZEl5M0cxQWdJPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzg4ODA2MjQxCWZpbGU6c2lnbmF0dXJlLWZpeHR1cmUudHh0CkJnd3ErWWF1YWZxUlBQWjNKT1JZQXhaZStrbytwNUx6a2kyM2h2RVkzU1psV3RZT2Vza200T1k2aUl2bGU5WGdlT2EyNmJNTi9GNURJTDBjSTFjdUNnPT0K";
        assert!(verify_signature_with_key(
            b"screenpipe persistent update fixture\n",
            signature,
            key
        )
        .is_ok());
        assert!(verify_signature_with_key(b"tampered\n", signature, key).is_err());
    }

    #[test]
    fn marker_matches_only_exact_program_files_executable() {
        let temp = tempfile::tempdir().unwrap();
        let program_files = temp.path().join("Program Files");
        let app_dir = program_files.join("screenpipe enterprise");
        let current = app_dir.join("screenpipe-app.exe");
        let marker = temp.path().join("enabled");
        std::fs::create_dir_all(&app_dir).unwrap();
        std::fs::write(&current, b"test").unwrap();
        std::fs::write(&marker, current.to_string_lossy().as_bytes()).unwrap();

        assert!(windows_install_matches(&marker, &current, &program_files));
        assert!(!windows_install_matches(
            &marker,
            &app_dir.join("sp-desktop.exe"),
            &program_files
        ));
        let user_exe = temp.path().join("LocalAppData").join("sp-desktop.exe");
        std::fs::create_dir_all(user_exe.parent().unwrap()).unwrap();
        std::fs::write(&user_exe, b"user").unwrap();
        std::fs::write(&marker, user_exe.to_string_lossy().as_bytes()).unwrap();
        assert!(!windows_install_matches(&marker, &user_exe, &program_files));
    }
}
