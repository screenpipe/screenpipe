// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use std::env;
use std::error::Error;
use std::ffi::{c_void, OsStr, OsString};
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::mem::size_of;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::Engine;
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Security::{
    DuplicateTokenEx, SecurityImpersonation, TokenPrimary, TOKEN_ALL_ACCESS,
};
use windows::Win32::Storage::FileSystem::{
    MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Environment::{CreateEnvironmentBlock, DestroyEnvironmentBlock};
use windows::Win32::System::RemoteDesktop::{
    ProcessIdToSessionId, WTSActive, WTSEnumerateSessionsW, WTSFreeMemory,
    WTSGetActiveConsoleSessionId, WTSQueryUserToken, WTS_CURRENT_SERVER_HANDLE, WTS_SESSION_INFOW,
};
use windows::Win32::System::Threading::{
    CreateProcessAsUserW, OpenProcess, QueryFullProcessImageNameW, CREATE_NEW_PROCESS_GROUP,
    CREATE_UNICODE_ENVIRONMENT, PROCESS_INFORMATION, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION, STARTUPINFOW,
};
use windows_service::define_windows_service;
use windows_service::service::{
    ServiceAccess, ServiceControl, ServiceControlAccept, ServiceErrorControl, ServiceExitCode,
    ServiceInfo, ServiceStartType, ServiceState, ServiceStatus, ServiceType,
};
use windows_service::service_control_handler::{self, ServiceControlHandlerResult};
use windows_service::service_dispatcher;
use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};

use crate::{
    is_path_within, log_path, marker_path, parse_pe_or_semver, path_eq, persistence_marker_path,
    select_active_session, state_dir, validate_update_request, UpdateRequest, APP_EXE,
    SERVICE_DESCRIPTION, SERVICE_DISPLAY_NAME, SERVICE_NAME, SERVICE_SDDL, UPDATER_EXE,
    UPDATE_FAILED_VERSION_FILE, UPDATE_PACKAGE_FILE, UPDATE_REQUEST_FILE, UPDATE_SIGNATURE_FILE,
    USER_UPDATE_REQUEST_DIR,
};

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

const ERROR_SERVICE_DOES_NOT_EXIST: i32 = 1060;
const STOP_WAIT_SECONDS: u64 = 20;
const APP_EXIT_WAIT_SECONDS: u64 = 15;
const INSTALLER_TIMEOUT_SECONDS: u64 = 10 * 60;
const UPDATE_STAGING_DIR: &str = "staging";
const LEGACY_PERSISTENCE_SERVICE_NAME: &str = "ScreenpipeEnterprisePersistence";

#[cfg(not(feature = "updater-e2e"))]
const ENTERPRISE_UPDATER_PUBLIC_KEY: &str =
    "untrusted comment: minisign public key: 22B46FD31CA9AC17\nRWQXrKkc02+0IiwFPFQnsaA4fm/4QQE9m5FYMEqGaqP3mIgTHx2/rMrg\n";

fn updater_public_key() -> Result<&'static str> {
    #[cfg(feature = "updater-e2e")]
    return option_env!("SCREENPIPE_UPDATER_E2E_PUBLIC_KEY_RAW")
        .ok_or_else(|| "updater-e2e requires SCREENPIPE_UPDATER_E2E_PUBLIC_KEY_RAW".into());
    #[cfg(not(feature = "updater-e2e"))]
    Ok(ENTERPRISE_UPDATER_PUBLIC_KEY)
}

define_windows_service!(ffi_service_main, service_main);

struct OwnedHandle(HANDLE);

impl OwnedHandle {
    fn new(handle: HANDLE) -> Self {
        Self(handle)
    }
}

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            let _ = unsafe { CloseHandle(self.0) };
        }
    }
}

pub fn run_updater_command() -> Result<()> {
    let args = env::args().collect::<Vec<_>>();
    match args.get(1).map(String::as_str) {
        Some("install") => install_updater(),
        Some("remove") => remove_updater(),
        Some(command) => Err(format!("unknown command: {command}").into()),
        None => {
            service_dispatcher::start(SERVICE_NAME, ffi_service_main)?;
            Ok(())
        }
    }
}

fn service_main(_arguments: Vec<OsString>) {
    if let Err(error) = run_service() {
        log_event("error", "service_failed", &error.to_string());
    }
}

fn run_service() -> Result<()> {
    let stop_requested = Arc::new(AtomicBool::new(false));
    let stop_flag = stop_requested.clone();
    let handler = move |control| match control {
        ServiceControl::Stop | ServiceControl::Shutdown => {
            stop_flag.store(true, Ordering::SeqCst);
            ServiceControlHandlerResult::NoError
        }
        ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
        _ => ServiceControlHandlerResult::NotImplemented,
    };
    let status_handle = service_control_handler::register(SERVICE_NAME, handler)?;
    status_handle.set_service_status(service_status(ServiceState::Running))?;
    log_event("info", "service_started", "on_demand_update_run");

    let run_result = perform_single_update_pass(&stop_requested);
    if let Err(ref error) = run_result {
        log_event("warn", "update_pass_failed", &error.to_string());
    }

    status_handle.set_service_status(service_status(ServiceState::Stopped))?;
    log_event("info", "service_stopped", "on_demand_idle");
    run_result
}

fn service_status(current_state: ServiceState) -> ServiceStatus {
    let running = current_state == ServiceState::Running;
    ServiceStatus {
        service_type: ServiceType::OWN_PROCESS,
        current_state,
        controls_accepted: if running {
            ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN
        } else {
            ServiceControlAccept::empty()
        },
        exit_code: ServiceExitCode::Win32(0),
        checkpoint: 0,
        wait_hint: Duration::default(),
        process_id: None,
    }
}

fn perform_single_update_pass(stop_requested: &AtomicBool) -> Result<()> {
    let app_path = installed_app_path()?;
    if persistence_owns_app(&app_path) {
        return Err("persistence supervisor owns this installation; refusing on-demand updater run".into());
    }
    if !marker_matches_app(&app_path) {
        return Err("machine updater marker does not match installed executable".into());
    }

    let program_data = env::var_os("ProgramData").ok_or("ProgramData is unavailable")?;
    let state = state_dir(Path::new(&program_data));
    reject_reparse_components(&state, Path::new(&program_data))?;
    validate_trusted_acl_namespace(&state)?;
    let staging = state.join(UPDATE_STAGING_DIR);

    let Some((requesting_profile, request)) = stage_next_user_request(&state, &staging)? else {
        log_event("info", "no_staged_request", "nothing to apply");
        return Ok(());
    };

    if stop_requested.load(Ordering::SeqCst) {
        let _ = fs::remove_dir_all(&staging);
        return Ok(());
    }

    let outcome = apply_staged_update(&app_path, &staging, &request, stop_requested);
    let _ = fs::remove_dir_all(&staging);

    match outcome {
        Ok(()) => {
            let _ = fs::remove_file(state.join(UPDATE_FAILED_VERSION_FILE));
            if let Some(install_dir) = app_path.parent() {
                sweep_sp_old_files(install_dir);
            }
            if request.relaunch {
                let _ = relaunch_for_user(&app_path, &requesting_profile);
            }
            log_event(
                "info",
                "update_applied",
                &format!("version={}", request.version),
            );
            Ok(())
        }
        Err(error) => {
            let _ = durable_write(
                &state.join(UPDATE_FAILED_VERSION_FILE),
                format!("{}\n", request.version).as_bytes(),
            );
            if request.relaunch && app_path.is_file() {
                let _ = relaunch_for_user(&app_path, &requesting_profile);
            }
            Err(error)
        }
    }
}

fn stage_next_user_request(
    state: &Path,
    staging: &Path,
) -> Result<Option<(PathBuf, UpdateRequest)>> {
    let candidate_profiles = candidate_user_profiles()?;
    for profile in candidate_profiles {
        let user_dir = profile.join(USER_UPDATE_REQUEST_DIR);
        let req_path = user_dir.join(UPDATE_REQUEST_FILE);
        if !req_path.exists() {
            continue;
        }
        if reject_reparse(&user_dir).is_err()
            || user_dir.parent().is_none_or(|dot_sp| reject_reparse(dot_sp).is_err())
            || reject_reparse(&req_path).is_err()
        {
            log_event("warn", "rejected_reparse_user_request", &user_dir.display().to_string());
            continue;
        }
        let raw = match fs::read(&req_path) {
            Ok(bytes) => bytes,
            Err(_) => continue,
        };
        let raw_slice = raw.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(&raw);
        let request: UpdateRequest = match serde_json::from_slice(raw_slice) {
            Ok(req) => req,
            Err(error) => {
                let _ = fs::remove_file(&req_path);
                return Err(format!("invalid update request JSON: {error}").into());
            }
        };
        if fs::read_to_string(state.join(UPDATE_FAILED_VERSION_FILE))
            .is_ok_and(|failed| failed.trim() == request.version)
        {
            let _ = fs::remove_file(&req_path);
            log_event(
                "info",
                "skipped_failed_version",
                &format!("version={}", request.version),
            );
            return Ok(None);
        }
        if request.package != UPDATE_PACKAGE_FILE || request.signature != UPDATE_SIGNATURE_FILE {
            let _ = fs::remove_file(&req_path);
            return Err("update request contains unexpected filenames".into());
        }
        let pkg_src = user_dir.join(UPDATE_PACKAGE_FILE);
        let sig_src = user_dir.join(UPDATE_SIGNATURE_FILE);
        reject_reparse(&pkg_src)?;
        reject_reparse(&sig_src)?;

        if staging.exists() {
            fs::remove_dir_all(staging)?;
        }
        create_protected_directory(staging, true)?;
        copy_replace(&pkg_src, &staging.join(UPDATE_PACKAGE_FILE))?;
        copy_replace(&sig_src, &staging.join(UPDATE_SIGNATURE_FILE))?;
        copy_replace(&req_path, &staging.join(UPDATE_REQUEST_FILE))?;
        let _ = fs::remove_file(&req_path);
        return Ok(Some((profile, request)));
    }
    Ok(None)
}

fn apply_staged_update(
    app_path: &Path,
    staging: &Path,
    request: &UpdateRequest,
    stop_requested: &AtomicBool,
) -> Result<()> {
    let staged_package = staging.join(UPDATE_PACKAGE_FILE);
    let staged_signature = staging.join(UPDATE_SIGNATURE_FILE);

    verify_update_signature_stream(&staged_package, &staged_signature)?;
    verify_authenticode_if_required(&staged_package)?;

    let installed_version = pe_product_version(app_path)?;
    let packaged_version = pe_product_version(&staged_package)?;
    validate_update_request(request, &installed_version, &packaged_version)
        .map_err(|error| -> Box<dyn Error + Send + Sync> { error.into() })?;

    wait_for_app_exit(app_path)?;
    if stop_requested.load(Ordering::SeqCst) {
        return Err("service stop requested before installer launch".into());
    }

    let install_dir = app_path
        .parent()
        .ok_or("installed app path has no parent directory")?;
    run_update_installer(&staged_package, install_dir)?;

    let updated_version = pe_product_version(app_path)?;
    let expected = parse_pe_or_semver(&request.version).ok_or("invalid requested semver")?;
    let actual = parse_pe_or_semver(&updated_version).ok_or("invalid post-update semver")?;
    if actual != expected {
        return Err(format!(
            "installed version after update is {updated_version}, expected {}",
            request.version
        )
        .into());
    }
    Ok(())
}

fn wait_for_app_exit(app_path: &Path) -> Result<()> {
    let deadline = Instant::now() + Duration::from_secs(APP_EXIT_WAIT_SECONDS);
    while Instant::now() < deadline {
        if matching_process_sessions(app_path)?.is_empty() {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(200));
    }
    Ok(())
}

fn run_update_installer(staged_package: &Path, install_dir: &Path) -> Result<()> {
    let mut installer = Command::new(staged_package)
        .args(["/S", "/P", "/UPDATE", "/SPALLUSERS"])
        // NSIS requires /D to be the final argument. Pin it to the verified
        // existing Program Files directory so an update cannot migrate the
        // machine install to the template's default destination.
        .arg(format!("/D={}", install_dir.display()))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    let installer_pid = installer.id();
    let deadline = Instant::now() + Duration::from_secs(INSTALLER_TIMEOUT_SECONDS);
    loop {
        if let Some(status) = installer.try_wait()? {
            log_event(
                "info",
                "update_installer_finished",
                &format!("pid={installer_pid} status={status}"),
            );
            if !status.success() {
                return Err(format!("update installer exited with {status}").into());
            }
            return Ok(());
        }
        if Instant::now() >= deadline {
            let _ = installer.kill();
            log_event(
                "error",
                "update_installer_timeout",
                &format!("pid={installer_pid}"),
            );
            return Err("update installer exceeded its deadline".into());
        }
        thread::sleep(Duration::from_millis(100));
    }
}

fn verify_update_signature_stream(package: &Path, signature: &Path) -> Result<()> {
    let public_key = minisign_verify::PublicKey::decode(updater_public_key()?)?;
    let encoded_signature = fs::read(signature)?;
    let encoded_str = std::str::from_utf8(&encoded_signature)?;
    let decoded = base64::engine::general_purpose::STANDARD.decode(encoded_str.trim())?;
    let signature = minisign_verify::Signature::decode(std::str::from_utf8(&decoded)?)?;
    let mut verifier = public_key.verify_stream(&signature)?;
    let mut file = fs::File::open(package)?;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        verifier.update(&buffer[..read]);
    }
    verifier.finalize()?;
    Ok(())
}

fn verify_authenticode_if_required(package: &Path) -> Result<()> {
    #[cfg(feature = "updater-e2e")]
    {
        let _ = package;
        Ok(())
    }
    #[cfg(not(feature = "updater-e2e"))]
    {
        verify_authenticode(package)
    }
}

#[repr(C)]
struct Guid {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

#[repr(C)]
struct WinTrustFileInfo {
    cb_struct: u32,
    pcwsz_file_path: *const u16,
    h_file: *mut c_void,
    pg_known_subject: *const Guid,
}

#[repr(C)]
struct WinTrustData {
    cb_struct: u32,
    p_policy_callback_data: *mut c_void,
    p_sip_client_data: *mut c_void,
    dw_ui_choice: u32,
    fdw_revocation_checks: u32,
    dw_union_choice: u32,
    p_file: *mut WinTrustFileInfo,
    dw_state_action: u32,
    h_wvt_state_data: *mut c_void,
    pwsz_url_reference: *const u16,
    dw_prov_flags: u32,
    dw_ui_context: u32,
    p_signature_settings: *mut c_void,
}

#[link(name = "wintrust")]
extern "system" {
    fn WinVerifyTrust(hwnd: *mut c_void, pg_action_id: *const Guid, p_wvt_data: *mut WinTrustData) -> i32;
}

pub fn verify_authenticode(path: &Path) -> Result<()> {
    const WTD_UI_NONE: u32 = 2;
    const WTD_REVOKE_NONE: u32 = 0;
    const WTD_CHOICE_FILE: u32 = 1;
    const WTD_STATEACTION_VERIFY: u32 = 1;
    const WTD_STATEACTION_CLOSE: u32 = 2;
    const WTD_CACHE_ONLY_URL_RETRIEVAL: u32 = 0x0000_1000;

    let action = Guid {
        data1: 0x00AA_C56B,
        data2: 0xCD44,
        data3: 0x11d0,
        data4: [0x8C, 0xC2, 0x00, 0xC0, 0x4F, 0xC2, 0x95, 0xEE],
    };
    let wide_path = wide(path.as_os_str());
    let mut file_info = WinTrustFileInfo {
        cb_struct: size_of::<WinTrustFileInfo>() as u32,
        pcwsz_file_path: wide_path.as_ptr(),
        h_file: ptr::null_mut(),
        pg_known_subject: ptr::null(),
    };
    let mut data = WinTrustData {
        cb_struct: size_of::<WinTrustData>() as u32,
        p_policy_callback_data: ptr::null_mut(),
        p_sip_client_data: ptr::null_mut(),
        dw_ui_choice: WTD_UI_NONE,
        fdw_revocation_checks: WTD_REVOKE_NONE,
        dw_union_choice: WTD_CHOICE_FILE,
        p_file: &mut file_info,
        dw_state_action: WTD_STATEACTION_VERIFY,
        h_wvt_state_data: ptr::null_mut(),
        pwsz_url_reference: ptr::null(),
        dw_prov_flags: WTD_CACHE_ONLY_URL_RETRIEVAL,
        dw_ui_context: 0,
        p_signature_settings: ptr::null_mut(),
    };
    let invalid_hwnd = (-1isize) as *mut c_void;
    let status = unsafe { WinVerifyTrust(invalid_hwnd, &action, &mut data) };
    data.dw_state_action = WTD_STATEACTION_CLOSE;
    let _ = unsafe { WinVerifyTrust(invalid_hwnd, &action, &mut data) };
    if status == 0 {
        Ok(())
    } else {
        Err(format!(
            "Authenticode verification failed for {} (status=0x{:08x})",
            path.display(),
            status as u32
        )
        .into())
    }
}

#[link(name = "version")]
extern "system" {
    fn GetFileVersionInfoSizeW(filename: *const u16, handle: *mut u32) -> u32;
    fn GetFileVersionInfoW(filename: *const u16, handle: u32, length: u32, data: *mut c_void) -> i32;
    fn VerQueryValueW(
        block: *const c_void,
        sub_block: *const u16,
        buffer: *mut *mut c_void,
        length: *mut u32,
    ) -> i32;
}

#[repr(C)]
struct VsFixedFileInfo {
    dw_signature: u32,
    dw_struc_version: u32,
    dw_file_version_ms: u32,
    dw_file_version_ls: u32,
    dw_product_version_ms: u32,
    dw_product_version_ls: u32,
}

pub fn pe_product_version(path: &Path) -> Result<String> {
    let path_wide = wide(path.as_os_str());
    let size = unsafe { GetFileVersionInfoSizeW(path_wide.as_ptr(), ptr::null_mut()) };
    if size == 0 {
        return Err(format!(
            "no PE version resource in {}: {}",
            path.display(),
            std::io::Error::last_os_error()
        )
        .into());
    }
    let mut data = vec![0u8; size as usize];
    if unsafe { GetFileVersionInfoW(path_wide.as_ptr(), 0, size, data.as_mut_ptr().cast()) } == 0 {
        return Err(format!(
            "failed reading PE version resource in {}: {}",
            path.display(),
            std::io::Error::last_os_error()
        )
        .into());
    }

    let mut lang_pairs: Vec<(u16, u16)> = Vec::new();
    let trans_query = wide(OsStr::new("\\VarFileInfo\\Translation"));
    let mut trans_ptr = ptr::null_mut::<c_void>();
    let mut trans_len = 0u32;
    if unsafe {
        VerQueryValueW(
            data.as_ptr().cast(),
            trans_query.as_ptr(),
            &mut trans_ptr,
            &mut trans_len,
        )
    } != 0
        && !trans_ptr.is_null()
        && trans_len >= 4
    {
        let words = unsafe { std::slice::from_raw_parts(trans_ptr.cast::<u16>(), (trans_len / 2) as usize) };
        for pair in words.chunks_exact(2) {
            lang_pairs.push((pair[0], pair[1]));
        }
    }
    for fallback in [(0x0409, 0x04b0), (0x0409, 0x04e4), (0x0000, 0x04b0)] {
        if !lang_pairs.contains(&fallback) {
            lang_pairs.push(fallback);
        }
    }

    for (lang, cp) in lang_pairs {
        for key in ["ProductVersion", "FileVersion"] {
            let query = wide(OsStr::new(&format!(
                "\\StringFileInfo\\{lang:04x}{cp:04x}\\{key}"
            )));
            let mut val_ptr = ptr::null_mut::<c_void>();
            let mut val_len = 0u32;
            if unsafe {
                VerQueryValueW(
                    data.as_ptr().cast(),
                    query.as_ptr(),
                    &mut val_ptr,
                    &mut val_len,
                )
            } != 0
                && !val_ptr.is_null()
                && val_len > 1
            {
                let slice = unsafe {
                    std::slice::from_raw_parts(val_ptr.cast::<u16>(), val_len.saturating_sub(1) as usize)
                };
                if let Ok(text) = String::from_utf16(slice) {
                    let trimmed = text.trim();
                    if !trimmed.is_empty() {
                        return Ok(trimmed.to_string());
                    }
                }
            }
        }
    }

    let root_query = wide(OsStr::new("\\"));
    let mut fixed_ptr = ptr::null_mut::<c_void>();
    let mut fixed_len = 0u32;
    if unsafe {
        VerQueryValueW(
            data.as_ptr().cast(),
            root_query.as_ptr(),
            &mut fixed_ptr,
            &mut fixed_len,
        )
    } != 0
        && !fixed_ptr.is_null()
        && (fixed_len as usize) >= size_of::<VsFixedFileInfo>()
    {
        let fixed = unsafe { &*fixed_ptr.cast::<VsFixedFileInfo>() };
        if fixed.dw_signature == 0xFEEF_04BD {
            let ms = fixed.dw_product_version_ms;
            let ls = fixed.dw_product_version_ls;
            return Ok(format!("{}.{}.{}", ms >> 16, ms & 0xffff, ls >> 16));
        }
    }

    Err(format!("could not extract ProductVersion from {}", path.display()).into())
}

fn candidate_user_profiles() -> Result<Vec<PathBuf>> {
    let mut profiles = Vec::new();
    if let Some(active) = active_interactive_session()? {
        if let Ok(Some(profile)) = user_profile_for_session(active) {
            profiles.push(profile);
        }
    }
    let mut sessions = ptr::null_mut::<WTS_SESSION_INFOW>();
    let mut count = 0;
    if unsafe { WTSEnumerateSessionsW(WTS_CURRENT_SERVER_HANDLE, 0, 1, &mut sessions, &mut count) }.is_ok() {
        let _guard = WtsMemory(sessions.cast());
        if !sessions.is_null() && count > 0 {
            let slice = unsafe { std::slice::from_raw_parts(sessions, count as usize) };
            for session in slice {
                if let Ok(Some(profile)) = user_profile_for_session(session.SessionId) {
                    if !profiles.iter().any(|existing| path_eq(existing, &profile)) {
                        profiles.push(profile);
                    }
                }
            }
        }
    }
    let system_drive = env::var_os("SystemDrive").unwrap_or_else(|| OsString::from("C:"));
    let users_root = Path::new(&system_drive).join("\\Users");
    if reject_reparse(&users_root).is_ok() {
        if let Ok(entries) = fs::read_dir(&users_root) {
            for entry in entries.flatten() {
                let candidate = entry.path();
                if candidate.is_dir()
                    && reject_reparse(&candidate).is_ok()
                    && !profiles.iter().any(|existing| path_eq(existing, &candidate))
                {
                    profiles.push(candidate);
                }
            }
        }
    }
    Ok(profiles)
}

fn relaunch_for_user(app_path: &Path, requesting_profile: &Path) -> Result<()> {
    let Some(session_id) = active_interactive_session()? else {
        return Ok(());
    };
    let active_profile = user_profile_for_session(session_id)?;
    if !active_profile.is_some_and(|active| path_eq(&active, requesting_profile))
        || matching_process_sessions(app_path)?.contains(&session_id)
    {
        return Ok(());
    }
    let pid = launch_in_session(app_path, session_id)?;
    log_event(
        "info",
        "app_relaunched",
        &format!("session={session_id} pid={pid}"),
    );
    Ok(())
}

fn user_profile_for_session(session_id: u32) -> Result<Option<PathBuf>> {
    let mut user_token = HANDLE::default();
    unsafe { WTSQueryUserToken(session_id, &mut user_token) }?;
    let user_token = OwnedHandle::new(user_token);
    let mut environment = ptr::null_mut();
    unsafe { CreateEnvironmentBlock(&mut environment, user_token.0, false) }?;
    let profile = environment_value(environment.cast(), "USERPROFILE").map(PathBuf::from);
    let _ = unsafe { DestroyEnvironmentBlock(environment) };
    Ok(profile)
}

fn environment_value(block: *const u16, name: &str) -> Option<OsString> {
    if block.is_null() {
        return None;
    }
    let mut offset = 0usize;
    while offset < 1_048_576 {
        let start = unsafe { block.add(offset) };
        let mut length = 0usize;
        while offset + length < 1_048_576 && unsafe { *start.add(length) } != 0 {
            length += 1;
        }
        if length == 0 {
            return None;
        }
        let entry = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(start, length) });
        if let Some((key, value)) = entry.split_once('=') {
            if key.eq_ignore_ascii_case(name) {
                return Some(OsString::from(value));
            }
        }
        offset += length + 1;
    }
    None
}

fn active_interactive_session() -> Result<Option<u32>> {
    let console = unsafe { WTSGetActiveConsoleSessionId() };
    let console = (console != u32::MAX).then_some(console);

    let mut sessions = ptr::null_mut::<WTS_SESSION_INFOW>();
    let mut count = 0;
    unsafe { WTSEnumerateSessionsW(WTS_CURRENT_SERVER_HANDLE, 0, 1, &mut sessions, &mut count) }?;
    let sessions_guard = WtsMemory(sessions.cast());
    let active_sessions = if sessions.is_null() || count == 0 {
        &[][..]
    } else {
        unsafe { std::slice::from_raw_parts(sessions, count as usize) }
    };
    let active_sessions = active_sessions
        .iter()
        .filter(|session| session.State == WTSActive)
        .map(|session| session.SessionId)
        .collect::<Vec<_>>();
    drop(sessions_guard);

    Ok(select_active_session(console, &active_sessions))
}

struct WtsMemory(*mut c_void);

impl Drop for WtsMemory {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { WTSFreeMemory(self.0) };
        }
    }
}

fn matching_process_sessions(app_path: &Path) -> Result<Vec<u32>> {
    let snapshot = OwnedHandle::new(unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)? });
    let mut entry = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut sessions = Vec::new();
    if unsafe { Process32FirstW(snapshot.0, &mut entry) }.is_err() {
        return Ok(sessions);
    }
    loop {
        let name_end = entry
            .szExeFile
            .iter()
            .position(|c| *c == 0)
            .unwrap_or(entry.szExeFile.len());
        let name = String::from_utf16_lossy(&entry.szExeFile[..name_end]);
        if name.eq_ignore_ascii_case(APP_EXE) {
            if let Some((session, process_path)) = process_identity(entry.th32ProcessID) {
                if path_eq(&process_path, app_path) {
                    sessions.push(session);
                }
            }
        }
        if unsafe { Process32NextW(snapshot.0, &mut entry) }.is_err() {
            break;
        }
    }
    Ok(sessions)
}

fn process_identity(pid: u32) -> Option<(u32, PathBuf)> {
    let mut session = 0;
    unsafe { ProcessIdToSessionId(pid, &mut session) }.ok()?;
    let process = OwnedHandle::new(
        unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?,
    );
    let mut buffer = vec![0u16; 32768];
    let mut length = buffer.len() as u32;
    unsafe {
        QueryFullProcessImageNameW(
            process.0,
            PROCESS_NAME_WIN32,
            PWSTR(buffer.as_mut_ptr()),
            &mut length,
        )
    }
    .ok()?;
    Some((
        session,
        PathBuf::from(OsString::from_wide(&buffer[..length as usize])),
    ))
}

fn launch_in_session(app_path: &Path, session_id: u32) -> Result<u32> {
    let mut user_token = HANDLE::default();
    unsafe { WTSQueryUserToken(session_id, &mut user_token) }?;
    let user_token = OwnedHandle::new(user_token);

    let mut primary_token = HANDLE::default();
    unsafe {
        DuplicateTokenEx(
            user_token.0,
            TOKEN_ALL_ACCESS,
            None,
            SecurityImpersonation,
            TokenPrimary,
            &mut primary_token,
        )
    }?;
    let primary_token = OwnedHandle::new(primary_token);

    let mut environment = ptr::null_mut();
    unsafe { CreateEnvironmentBlock(&mut environment, primary_token.0, false) }?;

    let mut application = wide(app_path.as_os_str());
    let mut command = wide(OsStr::new(&format!("\"{}\" --autostart", app_path.display())));
    let parent = app_path
        .parent()
        .ok_or("installed app path has no parent directory")?;
    let mut current_directory = wide(parent.as_os_str());
    let mut desktop = wide(OsStr::new("winsta0\\default"));
    let startup = STARTUPINFOW {
        cb: size_of::<STARTUPINFOW>() as u32,
        lpDesktop: PWSTR(desktop.as_mut_ptr()),
        ..Default::default()
    };
    let mut process = PROCESS_INFORMATION::default();
    let launch_result = unsafe {
        CreateProcessAsUserW(
            primary_token.0,
            PCWSTR(application.as_mut_ptr()),
            PWSTR(command.as_mut_ptr()),
            None,
            None,
            false,
            CREATE_UNICODE_ENVIRONMENT | CREATE_NEW_PROCESS_GROUP,
            Some(environment),
            PCWSTR(current_directory.as_mut_ptr()),
            &startup,
            &mut process,
        )
    };
    let _ = unsafe { DestroyEnvironmentBlock(environment) };
    launch_result?;
    let _process_handle = OwnedHandle::new(process.hProcess);
    let _thread_handle = OwnedHandle::new(process.hThread);
    Ok(process.dwProcessId)
}

pub fn service_info(updater_exe: &Path) -> ServiceInfo {
    ServiceInfo {
        name: OsString::from(SERVICE_NAME),
        display_name: OsString::from(SERVICE_DISPLAY_NAME),
        service_type: ServiceType::OWN_PROCESS,
        // Dormant on-demand service: NEVER AutoStart, NEVER runs 24x7.
        start_type: ServiceStartType::OnDemand,
        error_control: ServiceErrorControl::Normal,
        executable_path: updater_exe.to_path_buf(),
        launch_arguments: vec![],
        dependencies: vec![],
        account_name: None,
        account_password: None,
    }
}

fn install_updater() -> Result<()> {
    let updater = env::current_exe()?;
    if updater.file_name() != Some(OsStr::new(UPDATER_EXE)) {
        return Err("install must run from the packaged screenpipe-updater executable".into());
    }
    let app_path = installed_app_path()?;
    if !app_path.is_file() {
        return Err(format!("installed app is missing: {}", app_path.display()).into());
    }
    validate_program_files_install(&updater)?;

    if persistence_owns_app(&app_path) {
        return Err("persistence package owns this installation; refusing on-demand updater registration".into());
    }

    let program_data = env::var_os("ProgramData").ok_or("ProgramData is unavailable")?;
    retire_legacy_update_only_persistence_marker(Path::new(&program_data), &app_path);

    let updater_dir = state_dir(Path::new(&program_data));
    let state_parent = updater_dir
        .parent()
        .ok_or("updater state has no parent directory")?;
    reject_reparse_components(state_parent, Path::new(&program_data))?;
    create_protected_directory(state_parent, false)?;
    reject_reparse_components(&updater_dir, Path::new(&program_data))?;
    create_protected_directory(&updater_dir, true)?;
    protect_directory(
        updater
            .parent()
            .ok_or("updater has no installation directory")?,
    )?;
    protect_private_directory(&updater_dir)?;

    let _ = fs::remove_file(updater_dir.join(UPDATE_FAILED_VERSION_FILE));
    let _ = fs::remove_file(updater_dir.join(UPDATE_STAGING_DIR).join(UPDATE_REQUEST_FILE));

    let marker = marker_path(Path::new(&program_data));
    durable_write(&marker, app_path.as_os_str().to_string_lossy().as_bytes())?;
    protect_readable_file(&marker)?;

    register_ondemand_service(&updater)?;
    apply_service_dacl()?;

    log_event(
        "info",
        "updater_installed",
        &format!("app={} start_type=on_demand", app_path.display()),
    );
    Ok(())
}

fn retire_legacy_update_only_persistence_marker(program_data: &Path, app_path: &Path) {
    let legacy_marker = program_data
        .join("screenpipe")
        .join("persistence")
        .join("machine-update-enabled");
    let persistence_marker = persistence_marker_path(program_data);
    if persistence_marker.is_file() || !legacy_marker.is_file() {
        return;
    }
    let matches = fs::read_to_string(&legacy_marker)
        .ok()
        .is_some_and(|owner| path_eq(Path::new(owner.trim()), app_path));
    if matches {
        let _ = fs::remove_file(&legacy_marker);
        let _ = stop_and_delete_named_service(LEGACY_PERSISTENCE_SERVICE_NAME);
    }
}

fn register_ondemand_service(updater: &Path) -> Result<()> {
    let manager = ServiceManager::local_computer(
        None::<&str>,
        ServiceManagerAccess::CONNECT | ServiceManagerAccess::CREATE_SERVICE,
    )?;
    let info = service_info(updater);
    let access = ServiceAccess::QUERY_STATUS | ServiceAccess::CHANGE_CONFIG | ServiceAccess::DELETE;
    let service = match manager.open_service(SERVICE_NAME, access) {
        Ok(service) => {
            service.change_config(&info)?;
            service
        }
        Err(windows_service::Error::Winapi(error))
            if error.raw_os_error() == Some(ERROR_SERVICE_DOES_NOT_EXIST) =>
        {
            manager.create_service(&info, access)?
        }
        Err(error) => return Err(error.into()),
    };
    service.set_description(SERVICE_DESCRIPTION)?;
    Ok(())
}

fn apply_service_dacl() -> Result<()> {
    let system_root = env::var_os("SystemRoot").unwrap_or_else(|| OsString::from(r"C:\Windows"));
    let sc_exe = Path::new(&system_root).join("System32").join("sc.exe");
    let output = Command::new(&sc_exe)
        .args(["sdset", SERVICE_NAME, SERVICE_SDDL])
        .stdin(Stdio::null())
        .output()?;
    if !output.status.success() {
        return Err(format!(
            "sc.exe sdset failed ({}): {}",
            output.status,
            String::from_utf8_lossy(&output.stderr).trim()
        )
        .into());
    }
    Ok(())
}

fn remove_updater() -> Result<()> {
    let current = env::current_exe()?;
    let expected_app = current
        .parent()
        .ok_or("updater has no installation directory")?
        .join(APP_EXE);
    let program_data = env::var_os("ProgramData").ok_or("ProgramData is unavailable")?;
    let marker = marker_path(Path::new(&program_data));
    let owns = fs::read_to_string(&marker)
        .ok()
        .is_some_and(|owner| path_eq(Path::new(owner.trim()), &expected_app));
    if !owns {
        return Err("this installation does not own the ScreenpipeUpdater registration".into());
    }

    let _ = fs::remove_file(&marker);
    stop_and_delete_named_service(SERVICE_NAME)?;

    let state = state_dir(Path::new(&program_data));
    let _ = fs::remove_file(log_path(Path::new(&program_data)));
    let _ = fs::remove_file(state.join(UPDATE_FAILED_VERSION_FILE));
    let _ = fs::remove_dir_all(state.join(UPDATE_STAGING_DIR));
    let _ = fs::remove_dir(&state);
    Ok(())
}

fn stop_and_delete_named_service(name: &str) -> Result<()> {
    let manager = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)?;
    let access = ServiceAccess::STOP | ServiceAccess::QUERY_STATUS | ServiceAccess::DELETE;
    let service = match manager.open_service(name, access) {
        Ok(service) => service,
        Err(windows_service::Error::Winapi(error))
            if error.raw_os_error() == Some(ERROR_SERVICE_DOES_NOT_EXIST) =>
        {
            return Ok(())
        }
        Err(error) => return Err(error.into()),
    };

    if service.query_status()?.current_state != ServiceState::Stopped {
        let _ = service.stop();
        let deadline = Instant::now() + Duration::from_secs(STOP_WAIT_SECONDS);
        while service.query_status()?.current_state != ServiceState::Stopped {
            if Instant::now() >= deadline {
                return Err(format!("timed out waiting for {name} to stop").into());
            }
            thread::sleep(Duration::from_millis(200));
        }
    }
    service.delete()?;
    Ok(())
}

fn persistence_owns_app(app_path: &Path) -> bool {
    let Some(program_data) = env::var_os("ProgramData") else {
        return false;
    };
    fs::read_to_string(persistence_marker_path(Path::new(&program_data)))
        .ok()
        .is_some_and(|owner| path_eq(Path::new(owner.trim()), app_path))
}

fn marker_matches_app(app_path: &Path) -> bool {
    let Some(program_data) = env::var_os("ProgramData") else {
        return false;
    };
    fs::read_to_string(marker_path(Path::new(&program_data)))
        .ok()
        .is_some_and(|owner| path_eq(Path::new(owner.trim()), app_path))
}

fn installed_app_path() -> Result<PathBuf> {
    let executable = env::current_exe()?;
    let adjacent = executable
        .parent()
        .ok_or("updater has no installation directory")?
        .join(APP_EXE);
    let program_files = env::var_os("ProgramFiles").ok_or("ProgramFiles is unavailable")?;
    if !is_path_within(&adjacent, Path::new(&program_files)) {
        return Err(format!(
            "machine updater must reside under Program Files: {}",
            adjacent.display()
        )
        .into());
    }
    if adjacent.is_file() {
        return Ok(adjacent);
    }
    Err(format!("installed app is missing: {}", adjacent.display()).into())
}

fn validate_program_files_install(executable: &Path) -> Result<()> {
    let program_files = env::var_os("ProgramFiles").ok_or("ProgramFiles is unavailable")?;
    if is_path_within(executable, Path::new(&program_files)) {
        Ok(())
    } else {
        Err(format!(
            "machine updater installation must be under Program Files: {}",
            executable.display()
        )
        .into())
    }
}

fn sweep_sp_old_files(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if entry
            .file_name()
            .to_str()
            .is_some_and(|name| name.contains(".sp-old"))
        {
            let _ = fs::remove_file(entry.path());
        }
    }
}

fn copy_replace(from: &Path, to: &Path) -> Result<()> {
    let temp = to.with_extension("part");
    let _ = fs::remove_file(&temp);
    fs::copy(from, &temp)?;
    replace_file(&temp, to)
}

fn durable_write(path: &Path, bytes: &[u8]) -> Result<()> {
    let temp = path.with_extension("tmp");
    let mut file = fs::File::create(&temp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    replace_file(&temp, path)
}

fn replace_file(from: &Path, to: &Path) -> Result<()> {
    let from_wide = wide(from.as_os_str());
    let to_wide = wide(to.as_os_str());
    unsafe {
        MoveFileExW(
            PCWSTR(from_wide.as_ptr()),
            PCWSTR(to_wide.as_ptr()),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    }?;
    Ok(())
}

fn protect_directory(path: &Path) -> Result<()> {
    protect_path(
        path,
        &[
            "*S-1-5-18:F",
            "*S-1-5-18:(OI)(CI)F",
            "*S-1-5-32-544:F",
            "*S-1-5-32-544:(OI)(CI)F",
            "*S-1-5-32-545:RX",
            "*S-1-5-32-545:(OI)(CI)RX",
        ],
    )
}

fn protect_private_directory(path: &Path) -> Result<()> {
    protect_path(
        path,
        &[
            "*S-1-5-18:F",
            "*S-1-5-18:(OI)(CI)F",
            "*S-1-5-32-544:F",
            "*S-1-5-32-544:(OI)(CI)F",
        ],
    )
}

fn protect_readable_file(path: &Path) -> Result<()> {
    protect_path(path, &["*S-1-5-18:F", "*S-1-5-32-544:F", "*S-1-5-32-545:R"])
}

fn create_protected_directory(path: &Path, private: bool) -> Result<()> {
    if path.exists() {
        return if private {
            protect_private_directory(path)
        } else {
            protect_directory(path)
        };
    }

    const CREATE_WITH_ACL: &str = r#"
$ErrorActionPreference = 'Stop'
$security = New-Object System.Security.AccessControl.DirectorySecurity
$security.SetSecurityDescriptorSddlForm($env:SCREENPIPE_DIRECTORY_SDDL)
[System.IO.Directory]::CreateDirectory($env:SCREENPIPE_ACL_PATH, $security) | Out-Null
"#;
    let sddl = if private {
        "O:BAG:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"
    } else {
        "O:BAG:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;BU)"
    };
    let encoded_script = base64::engine::general_purpose::STANDARD.encode(
        CREATE_WITH_ACL
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect::<Vec<_>>(),
    );
    let system_root = env::var_os("SystemRoot").unwrap_or_else(|| OsString::from(r"C:\Windows"));
    let ps = Path::new(&system_root)
        .join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let status = Command::new(&ps)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-EncodedCommand",
            &encoded_script,
        ])
        .env("SCREENPIPE_ACL_PATH", path)
        .env("SCREENPIPE_DIRECTORY_SDDL", sddl)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()?;
    if !status.success() {
        return Err(format!(
            "failed to create protected updater directory {}: {status}",
            path.display()
        )
        .into());
    }
    if private {
        protect_private_directory(path)
    } else {
        protect_directory(path)
    }
}

fn protect_path(path: &Path, grants: &[&str]) -> Result<()> {
    reject_reparse(path)?;
    validate_trusted_acl_namespace(path)?;
    run_icacls(
        path,
        &[
            "/grant:r",
            "*S-1-5-18:F",
            "*S-1-5-18:(OI)(CI)F",
            "*S-1-5-32-544:F",
            "*S-1-5-32-544:(OI)(CI)F",
        ],
    )?;
    run_icacls(path, &["/inheritance:r"])?;
    run_icacls(
        path,
        &["/remove:g", "*S-1-1-0", "*S-1-5-11", "*S-1-5-32-545"],
    )?;
    let mut grant_args = vec!["/grant:r"];
    grant_args.extend_from_slice(grants);
    run_icacls(path, &grant_args)
}

fn validate_trusted_acl_namespace(path: &Path) -> Result<()> {
    const VALIDATE_ACL: &str = r#"
$ErrorActionPreference = 'Stop'
$attributes = [System.IO.File]::GetAttributes($env:SCREENPIPE_ACL_PATH)
if (($attributes -band [System.IO.FileAttributes]::Directory) -ne 0) {
  $acl = [System.IO.Directory]::GetAccessControl($env:SCREENPIPE_ACL_PATH)
} else {
  $acl = [System.IO.File]::GetAccessControl($env:SCREENPIPE_ACL_PATH)
}
$owner = $acl.Owner
try { $owner = ([System.Security.Principal.NTAccount]$owner).Translate([System.Security.Principal.SecurityIdentifier]).Value } catch {}
$trustedOwners = @(
  'S-1-5-18',
  'S-1-5-32-544',
  'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'
)
if ($owner -notin $trustedOwners) { exit 40 }
$write = [System.Security.AccessControl.FileSystemRights]::WriteData -bor
         [System.Security.AccessControl.FileSystemRights]::CreateFiles -bor
         [System.Security.AccessControl.FileSystemRights]::AppendData -bor
         [System.Security.AccessControl.FileSystemRights]::CreateDirectories -bor
         [System.Security.AccessControl.FileSystemRights]::WriteExtendedAttributes -bor
         [System.Security.AccessControl.FileSystemRights]::WriteAttributes -bor
         [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles -bor
         [System.Security.AccessControl.FileSystemRights]::ChangePermissions -bor
         [System.Security.AccessControl.FileSystemRights]::TakeOwnership -bor
         [System.Security.AccessControl.FileSystemRights]::Delete
foreach ($rule in $acl.Access) {
  $sid = $rule.IdentityReference
  try { $sid = $sid.Translate([System.Security.Principal.SecurityIdentifier]).Value } catch { $sid = [string]$sid }
  $trusted = $sid -in $trustedOwners
  $trustedCreatorOwner = $sid -eq 'S-1-3-0' -and
    $rule.InheritanceFlags -ne [System.Security.AccessControl.InheritanceFlags]::None -and
    (($rule.PropagationFlags -band [System.Security.AccessControl.PropagationFlags]::InheritOnly) -ne 0)
  $trusted = $trusted -or $trustedCreatorOwner
  if (-not $trusted -and $rule.AccessControlType -eq 'Allow' -and (($rule.FileSystemRights -band $write) -ne 0)) { exit 42 }
}
exit 0
"#;
    let encoded_script = base64::engine::general_purpose::STANDARD.encode(
        VALIDATE_ACL
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect::<Vec<_>>(),
    );
    let system_root = env::var_os("SystemRoot").unwrap_or_else(|| OsString::from(r"C:\Windows"));
    let ps = Path::new(&system_root)
        .join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let output = Command::new(&ps)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-EncodedCommand",
            &encoded_script,
        ])
        .env("SCREENPIPE_ACL_PATH", path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!(
            "refusing hostile or untrusted updater namespace {} (ACL validation exit {:?}: {})",
            path.display(),
            output.status.code(),
            String::from_utf8_lossy(&output.stderr).trim()
        )
        .into())
    }
}

fn run_icacls(path: &Path, args: &[&str]) -> Result<()> {
    let system_root = env::var_os("SystemRoot").unwrap_or_else(|| OsString::from(r"C:\Windows"));
    let icacls = Path::new(&system_root).join("System32").join("icacls.exe");
    let status = Command::new(&icacls)
        .arg(path)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()?;
    status
        .success()
        .then_some(())
        .ok_or_else(|| format!("icacls failed for {} with {status}", path.display()).into())
}

fn reject_reparse_components(path: &Path, trusted_root: &Path) -> Result<()> {
    let mut current = Some(path);
    while let Some(component) = current {
        if component.exists() {
            reject_reparse(component)?;
        }
        if path_eq(component, trusted_root) {
            return Ok(());
        }
        current = component.parent();
    }
    Err("updater path is outside ProgramData".into())
}

fn reject_reparse(path: &Path) -> Result<()> {
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    let metadata = fs::symlink_metadata(path)?;
    if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(format!("refusing reparse point: {}", path.display()).into());
    }
    Ok(())
}

fn wide(value: &OsStr) -> Vec<u16> {
    value.encode_wide().chain(Some(0)).collect()
}

fn log_event(level: &str, event: &str, detail: &str) {
    let Some(program_data) = env::var_os("ProgramData") else {
        return;
    };
    let state = state_dir(Path::new(&program_data));
    if !state.is_dir()
        || reject_reparse_components(&state, Path::new(&program_data)).is_err()
    {
        return;
    }
    let path = log_path(Path::new(&program_data));
    if path.exists() && reject_reparse(&path).is_err() {
        return;
    }
    let Ok(mut log) = OpenOptions::new().create(true).append(true).open(path) else {
        return;
    };
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default();
    let detail = detail.replace(['\r', '\n'], " ");
    let _ = writeln!(
        log,
        "timestamp={timestamp} level={level} event={event} detail={detail}"
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn service_registration_is_strictly_ondemand_and_never_autostart() {
        let info = service_info(Path::new(
            r"C:\Program Files\screenpipe enterprise\screenpipe-updater.exe",
        ));
        assert_eq!(info.name, OsString::from("ScreenpipeUpdater"));
        assert_eq!(info.start_type, ServiceStartType::OnDemand);
        assert_ne!(info.start_type, ServiceStartType::AutoStart);
        assert_eq!(info.account_name, None);
        assert!(info.launch_arguments.is_empty());
    }

    #[test]
    fn reads_pe_product_version_without_powershell() {
        let cmd = Path::new(r"C:\Windows\System32\cmd.exe");
        let version = pe_product_version(cmd).expect("cmd.exe should have PE version info");
        assert!(!version.is_empty(), "expected non-empty PE version");
    }

    #[test]
    fn authenticode_rejects_unsigned_payload() {
        let tmp = env::temp_dir().join(format!("sp-unsigned-{}.exe", std::process::id()));
        fs::write(&tmp, b"MZ-not-signed").unwrap();
        let res = verify_authenticode(&tmp);
        let _ = fs::remove_file(&tmp);
        assert!(res.is_err(), "unsigned binary must fail WinVerifyTrust");
    }
}
