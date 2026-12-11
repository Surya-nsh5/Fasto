use std::ffi::{CStr, CString, c_char};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::time::UNIX_EPOCH;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::archive::{self, Kind, storage::Reads};
use crate::engine::{Outcome, Progress, Run};
use crate::pack::{self, Method};
use crate::replace::Choices;
use crate::session::{self, Output, State};

/// Layout of the 32-byte shared progress buffer passed from Node/koffi:
/// - 0..8:   processedBytes (u64)
/// - 8..16:  totalBytes (u64)
/// - 16..20: cancelFlag (u32: 0 = running, 1 = stop/pause)
/// - 20..24: stageCode (u32: 0 = idle, 1 = verifying, 2 = extracting, 3 = packing)
#[repr(C)]
pub struct SharedProgress {
    pub processed_bytes: AtomicU64,
    pub total_bytes: AtomicU64,
    pub cancel_flag: AtomicU32,
    pub stage_code: AtomicU32,
}

impl SharedProgress {
    unsafe fn from_ptr<'a>(ptr: *mut u8) -> Option<&'a Self> {
        if ptr.is_null() {
            return None;
        }
        Some(unsafe { &*(ptr as *const Self) })
    }

    fn is_cancelled(&self) -> bool {
        self.cancel_flag.load(Ordering::Relaxed) != 0
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FfiEnvelope<T: Serialize> {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    data: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    existing_paths: Option<Vec<String>>,
}

fn ok_json<T: Serialize>(data: T) -> *mut c_char {
    let env = FfiEnvelope {
        ok: true,
        data: Some(data),
        error: None,
        error_code: None,
        existing_paths: None,
    };
    to_c_json(&env)
}

fn err_json(code: &str, err: impl std::fmt::Display, existing: Option<Vec<String>>) -> *mut c_char {
    let env: FfiEnvelope<()> = FfiEnvelope {
        ok: false,
        data: None,
        error: Some(err.to_string()),
        error_code: Some(code.to_string()),
        existing_paths: existing,
    };
    to_c_json(&env)
}

fn classify_error(err: &anyhow::Error) -> &'static str {
    if err.is::<archive::WrongPassword>() {
        "wrong_password"
    } else if err.is::<archive::PasswordNeeded>() {
        "password_needed"
    } else if err.is::<archive::Damaged>() || err.is::<archive::DamagedData>() {
        "damaged"
    } else if err.is::<archive::Unsupported>() {
        "unsupported"
    } else if err.is::<pack::NoSpace>() {
        "no_space"
    } else {
        #[cfg(feature = "rar")]
        if err.is::<archive::MissingRarVolume>() || err.is::<archive::MovedRarVolume>() {
            return "missing_volume";
        }
        let msg = format!("{err:#}").to_lowercase();
        if msg.contains("not enough free space")
            || msg.contains("storage full")
            || msg.contains("disk is full")
        {
            "no_space"
        } else if msg.contains("password") {
            if msg.contains("incorrect") || msg.contains("wrong") {
                "wrong_password"
            } else {
                "password_needed"
            }
        } else {
            "error"
        }
    }
}

fn clean_path(p: &Path) -> String {
    let s = p.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = s.strip_prefix(r"\\?\") {
        rest.to_owned()
    } else {
        s.into_owned()
    }
}

fn to_c_json<T: Serialize>(val: &T) -> *mut c_char {
    let json = serde_json::to_string(val)
        .unwrap_or_else(|e| format!("{{\"ok\":false,\"error\":\"serialization failed: {e}\"}}"));
    CString::new(json)
        .unwrap_or_else(|_| CString::new("{\"ok\":false,\"error\":\"interior nul\"}").unwrap())
        .into_raw()
}

unsafe fn read_c_str(ptr: *const c_char) -> Result<String, String> {
    if ptr.is_null() {
        return Err("null input pointer".into());
    }
    unsafe { CStr::from_ptr(ptr) }
        .to_str()
        .map(str::to_owned)
        .map_err(|e| format!("invalid UTF-8 input: {e}"))
}

#[unsafe(no_mangle)]
pub extern "C" fn fasto_archive_free_string(ptr: *mut c_char) {
    if !ptr.is_null() {
        unsafe {
            drop(CString::from_raw(ptr));
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DetectResult {
    is_archive: bool,
    strict_archive: bool,
    format: Option<String>,
    primary_path: String,
}

#[unsafe(no_mangle)]
pub extern "C" fn fasto_archive_detect(path_ptr: *const c_char) -> *mut c_char {
    let path_str = match unsafe { read_c_str(path_ptr) } {
        Ok(s) => s,
        Err(e) => return err_json("invalid_args", e, None),
    };
    let path = PathBuf::from(&path_str);
    let primary = session::locate(&path)
        .map(|(p, _)| p)
        .unwrap_or_else(|_| path.clone());
    let strict_fmt = archive::nested_kind(&path).map(str::to_string);
    let detected_fmt = strict_fmt
        .clone()
        .or_else(|| archive::detect(&primary).map(str::to_string));

    ok_json(DetectResult {
        is_archive: detected_fmt.is_some(),
        strict_archive: strict_fmt.is_some(),
        format: detected_fmt,
        primary_path: clean_path(&primary),
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InspectRequest {
    archive_path: String,
    password: Option<String>,
    output_dir: Option<String>,
    #[serde(default = "default_true")]
    keep_archive: bool,
    #[serde(default)]
    keep_free_bytes: u64,
}

fn default_true() -> bool {
    true
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SpacePlanDto {
    free_bytes: u64,
    needed_bytes: u64,
    keep_free_bytes: u64,
    fits: bool,
    free_after_bytes: u64,
    keep_archive: bool,
    normal_needs_bytes: u64,
    in_place_needs_bytes: u64,
    reclaims: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ArchiveEntryDto {
    path: String,
    kind: &'static str,
    size_bytes: u64,
    mode: Option<u32>,
    modified_at_ms: Option<u64>,
    encrypted: bool,
    hard_link_target: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InspectResult {
    format: String,
    primary_path: String,
    default_output_dir: String,
    state: &'static str,
    archive_size_bytes: u64,
    output_size_bytes: u64,
    original_total_bytes: u64,
    already_extracted_bytes: u64,
    entry_count: usize,
    encrypted: bool,
    is_split: bool,
    space_plan: SpacePlanDto,
    entries: Vec<ArchiveEntryDto>,
}

#[unsafe(no_mangle)]
pub extern "C" fn fasto_archive_inspect(req_ptr: *const c_char) -> *mut c_char {
    let raw = match unsafe { read_c_str(req_ptr) } {
        Ok(s) => s,
        Err(e) => return err_json("invalid_args", e, None),
    };
    let req: InspectRequest = match serde_json::from_str(&raw) {
        Ok(r) => r,
        Err(e) => return err_json("invalid_args", format!("invalid JSON: {e}"), None),
    };
    let result = std::panic::catch_unwind(|| inspect_impl(req));
    match result {
        Ok(Ok(data)) => ok_json(data),
        Ok(Err(e)) => err_json(classify_error(&e), format!("{e:#}"), None),
        Err(_) => err_json("panic", "unexpected native panic while inspecting archive", None),
    }
}

fn inspect_impl(req: InspectRequest) -> Result<InspectResult> {
    let archive_path = PathBuf::from(&req.archive_path);
    let (primary, paths) = session::locate(&archive_path)?;
    let output = match req.output_dir.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(dir) => Output::Named(PathBuf::from(dir)),
        None => Output::Default,
    };
    let reads = Arc::new(Reads::default());
    let state = session::open(
        &primary,
        &paths,
        output,
        None,
        false,
        req.password.as_deref(),
        &reads,
    )?;

    match state {
        State::Fresh(job, out) => {
            let total = job.remaining_size();
            build_inspect(
                &job,
                &out,
                false,
                req.keep_archive,
                req.keep_free_bytes,
                total,
                0,
            )
        }
        State::Resume(job, journal) => {
            let remaining = job.remaining_size();
            let orig_total = journal.total_size.max(remaining);
            let done_bytes = orig_total.saturating_sub(remaining);
            build_inspect(
                &job,
                &journal.output,
                true,
                journal.keep,
                req.keep_free_bytes,
                orig_total,
                done_bytes,
            )
        }
        State::Orphan(journal) => {
            anyhow::bail!(
                "archive {} was already extracted to {} and only cleanup remains",
                primary.display(),
                journal.output.display()
            )
        }
    }
}

fn build_inspect(
    job: &crate::engine::Job,
    out: &Path,
    resuming: bool,
    keep_archive: bool,
    keep_free_bytes: u64,
    original_total_bytes: u64,
    already_extracted_bytes: u64,
) -> Result<InspectResult> {
    if job.encrypted() {
        job.check_password()?;
    }
    let space = session::plan(job, out, resuming, keep_free_bytes, keep_archive)?;
    let mut entries = Vec::new();
    for unit in job.units.iter().rev() {
        for item in &unit.items {
            let (kind, hard_link_target) = match &item.kind {
                Kind::File => ("file", None),
                Kind::Dir => ("directory", None),
                Kind::Symlink => ("symlink", None),
                Kind::HardLink(target) => ("hard_link", Some(target.to_string_lossy().into_owned())),
            };
            let modified_at_ms = item
                .mtime
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64);
            entries.push(ArchiveEntryDto {
                path: item.path.to_string_lossy().replace('\\', "/"),
                kind,
                size_bytes: item.size,
                mode: item.mode,
                modified_at_ms,
                encrypted: unit.encrypted,
                hard_link_target,
            });
        }
    }
    Ok(InspectResult {
        format: job.format_name.to_string(),
        primary_path: clean_path(job.storage.primary()),
        default_output_dir: clean_path(out),
        state: if resuming { "resuming" } else { "fresh" },
        archive_size_bytes: job.storage.original_len(),
        output_size_bytes: job.remaining_size(),
        original_total_bytes,
        already_extracted_bytes,
        entry_count: entries.len(),
        encrypted: job.encrypted(),
        is_split: job.storage.parts().len() > 1,
        space_plan: SpacePlanDto {
            free_bytes: space.free,
            needed_bytes: space.needed,
            keep_free_bytes: space.keep_free,
            fits: space.fits,
            free_after_bytes: space.free_after,
            keep_archive: space.keep_archive,
            normal_needs_bytes: space.normal_needs,
            in_place_needs_bytes: space.in_place_needs,
            reclaims: space.reclaims,
        },
        entries,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TestRequest {
    archive_path: String,
    password: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TestResult {
    format: String,
    primary_path: String,
    verified_bytes: u64,
    entry_count: usize,
    sfv_checked: bool,
}

#[unsafe(no_mangle)]
pub extern "C" fn fasto_archive_test(req_ptr: *const c_char, progress_ptr: *mut u8) -> *mut c_char {
    let raw = match unsafe { read_c_str(req_ptr) } {
        Ok(s) => s,
        Err(e) => return err_json("invalid_args", e, None),
    };
    let req: TestRequest = match serde_json::from_str(&raw) {
        Ok(r) => r,
        Err(e) => return err_json("invalid_args", format!("invalid JSON: {e}"), None),
    };
    let shared = unsafe { SharedProgress::from_ptr(progress_ptr) };
    let result = std::panic::catch_unwind(|| test_impl(req, shared));
    match result {
        Ok(Ok(data)) => ok_json(data),
        Ok(Err(e)) => {
            if shared.is_some_and(SharedProgress::is_cancelled) {
                err_json("cancelled", "verification cancelled", None)
            } else {
                err_json(classify_error(&e), format!("{e:#}"), None)
            }
        }
        Err(_) => err_json("panic", "unexpected native panic while verifying archive", None),
    }
}

fn test_impl(req: TestRequest, shared: Option<&SharedProgress>) -> Result<TestResult> {
    let archive_path = PathBuf::from(&req.archive_path);
    let (primary, _) = session::locate(&archive_path)?;
    let job = crate::engine::Job::open(
        &primary,
        false,
        req.password.as_deref(),
        Arc::new(Reads::default()),
    )?;
    if job.encrypted() {
        job.check_password()?;
    }
    let total = job.remaining_size();
    let stop = AtomicBool::new(false);
    if let Some(sp) = shared {
        sp.stage_code.store(1, Ordering::Relaxed);
        sp.total_bytes.store(total, Ordering::Relaxed);
        sp.processed_bytes.store(0, Ordering::Relaxed);
    }
    let sfv_checked = session::check_sfv(&job.storage, &|| {
        if shared.is_some_and(SharedProgress::is_cancelled) {
            stop.store(true, Ordering::Relaxed);
            true
        } else {
            false
        }
    })?
    .is_some();

    let on_bytes = |n: u64| {
        if let Some(sp) = shared {
            sp.processed_bytes.fetch_add(n, Ordering::Relaxed);
            if sp.is_cancelled() {
                stop.store(true, Ordering::Relaxed);
            }
        }
    };
    job.verify_cancellable(&on_bytes, &stop)?;
    let entry_count = job.units.iter().map(|u| u.items.len()).sum();
    Ok(TestResult {
        format: job.format_name.to_string(),
        primary_path: clean_path(&primary),
        verified_bytes: total,
        entry_count,
        sfv_checked,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExtractRequest {
    archive_path: String,
    output_dir: Option<String>,
    password: Option<String>,
    #[serde(default = "default_true")]
    keep_archive: bool,
    #[serde(default)]
    verify_first: bool,
    #[serde(default = "default_existing_mode")]
    existing_mode: String,
    selected_paths: Option<Vec<String>>,
    #[serde(default)]
    keep_free_bytes: u64,
    #[serde(default)]
    skip_damaged: bool,
}

fn default_existing_mode() -> String {
    "fail".to_string()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CompletedEntryDto {
    path: String,
    size_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExtractResult {
    status: &'static str,
    format: String,
    primary_path: String,
    output_dir: String,
    processed_bytes: u64,
    total_bytes: u64,
    resumed_from_bytes: u64,
    entry_count: usize,
    warning: Option<String>,
    damaged_count: usize,
    completed_entries: Vec<CompletedEntryDto>,
    remaining_entry_count: usize,
}

enum ExtractOutcome {
    Done(ExtractResult),
    ExistingConflict(Vec<String>),
}

#[unsafe(no_mangle)]
pub extern "C" fn fasto_archive_extract(
    req_ptr: *const c_char,
    progress_ptr: *mut u8,
) -> *mut c_char {
    let raw = match unsafe { read_c_str(req_ptr) } {
        Ok(s) => s,
        Err(e) => return err_json("invalid_args", e, None),
    };
    let req: ExtractRequest = match serde_json::from_str(&raw) {
        Ok(r) => r,
        Err(e) => return err_json("invalid_args", format!("invalid JSON: {e}"), None),
    };
    let shared = unsafe { SharedProgress::from_ptr(progress_ptr) };
    let result = std::panic::catch_unwind(|| extract_impl(req, shared));
    match result {
        Ok(Ok(ExtractOutcome::Done(data))) => ok_json(data),
        Ok(Ok(ExtractOutcome::ExistingConflict(paths))) => err_json(
            "existing_files",
            format!("{} destination file(s) already exist", paths.len()),
            Some(paths),
        ),
        Ok(Err(e)) => err_json(classify_error(&e), format!("{e:#}"), None),
        Err(_) => err_json("panic", "unexpected native panic while extracting archive", None),
    }
}

fn extract_impl(req: ExtractRequest, shared: Option<&SharedProgress>) -> Result<ExtractOutcome> {
    let archive_path = PathBuf::from(&req.archive_path);
    let (primary, paths) = session::locate(&archive_path)?;
    let output = match req.output_dir.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(dir) => Output::Named(PathBuf::from(dir)),
        None => Output::Default,
    };
    let only: Option<Vec<PathBuf>> = req
        .selected_paths
        .as_ref()
        .filter(|v| !v.is_empty())
        .map(|v| v.iter().map(PathBuf::from).collect());
    let keep_archive = if only.is_some() { true } else { req.keep_archive };
    let reads = Arc::new(Reads::default());
    let state = session::open(
        &primary,
        &paths,
        output,
        only.as_deref(),
        true,
        req.password.as_deref(),
        &reads,
    )?;

    let (mut job, journal, total_bytes, already_bytes, entry_count, format_name, output_for_recheck) =
        match state {
            State::Fresh(job, out) => {
                if job.encrypted() {
                    job.check_password()?;
                }
                let total = job.remaining_size();
                let entries = job.units.iter().map(|u| u.items.len()).sum();
                let fmt = job.format_name.to_string();
                let space = session::plan(&job, &out, false, req.keep_free_bytes, keep_archive)?;
                if !space.fits {
                    anyhow::bail!(
                        "not enough free space to extract (need {} bytes, {} bytes available)",
                        space.needed.saturating_add(space.keep_free),
                        space.free
                    );
                }

                let found = session::existing(&job, &out)?;
                let replace_choices: Option<Choices> = if found.is_empty() {
                    None
                } else {
                    match req.existing_mode.as_str() {
                        "replace" => Some(Choices::default()),
                        "skip" => Some(Choices {
                            keep: found,
                            both: Vec::new(),
                        }),
                        "rename" => Some(Choices {
                            keep: Vec::new(),
                            both: found,
                        }),
                        _ => {
                            return Ok(ExtractOutcome::ExistingConflict(
                                found
                                    .into_iter()
                                    .map(|p| p.to_string_lossy().replace('\\', "/"))
                                    .collect(),
                            ));
                        }
                    }
                };

                if req.verify_first {
                    let stop = AtomicBool::new(false);
                    if let Some(sp) = shared {
                        sp.stage_code.store(1, Ordering::Relaxed);
                        sp.total_bytes.store(total, Ordering::Relaxed);
                        sp.processed_bytes.store(0, Ordering::Relaxed);
                    }
                    let on_verify = |n: u64| {
                        if let Some(sp) = shared {
                            sp.processed_bytes.fetch_add(n, Ordering::Relaxed);
                            if sp.is_cancelled() {
                                stop.store(true, Ordering::Relaxed);
                            }
                        }
                    };
                    job.verify_cancellable(&on_verify, &stop)?;
                }

                let journal =
                    session::begin(&job, &paths, out.clone(), keep_archive, replace_choices.as_ref())?;
                (job, journal, total, 0u64, entries, fmt, out)
            }
            State::Resume(job, journal) => {
                if job.encrypted() {
                    job.check_password()?;
                }
                let remaining = job.remaining_size();
                let orig_total = journal.total_size.max(remaining);
                let done_bytes = orig_total.saturating_sub(remaining);
                let entries = job.units.iter().map(|u| u.items.len()).sum();
                let fmt = job.format_name.to_string();
                let space = session::plan(
                    &job,
                    &journal.output,
                    true,
                    req.keep_free_bytes,
                    journal.keep,
                )?;
                if !space.fits {
                    anyhow::bail!(
                        "not enough free space to resume extraction (need {} bytes, {} bytes available)",
                        space.needed.saturating_add(space.keep_free),
                        space.free
                    );
                }
                let out_copy = journal.output.clone();
                (job, journal, orig_total, done_bytes, entries, fmt, out_copy)
            }
            State::Orphan(mut journal) => {
                let out = journal.output.clone();
                let fin = crate::engine::finish_orphaned(&mut journal, &paths)?;
                return Ok(ExtractOutcome::Done(ExtractResult {
                    status: "completed",
                    format: journal.format,
                    primary_path: clean_path(&primary),
                    output_dir: clean_path(&out),
                    processed_bytes: journal.total_size,
                    total_bytes: journal.total_size,
                    resumed_from_bytes: journal.total_size,
                    entry_count: 0,
                    warning: fin.notice(),
                    damaged_count: fin.damaged.len(),
                    completed_entries: Vec::new(),
                    remaining_entry_count: 0,
                }));
            }
        };

    let before_entries: Vec<(String, u64)> = job
        .units
        .iter()
        .rev()
        .flat_map(|u| u.items.iter())
        .filter(|item| matches!(item.kind, Kind::File))
        .map(|item| (item.path.to_string_lossy().replace('\\', "/"), item.size))
        .collect();

    let mut journal = journal;
    if req.skip_damaged {
        session::skip_damaged(&mut job, &mut journal, &paths)?;
    }

    let out_dir = journal.output.clone();
    let stop = Arc::new(AtomicBool::new(false));
    let processed_acc = Arc::new(AtomicU64::new(0));
    if let Some(sp) = shared {
        sp.stage_code.store(2, Ordering::Relaxed);
        sp.total_bytes.store(total_bytes, Ordering::Relaxed);
        sp.processed_bytes.store(already_bytes, Ordering::Relaxed);
    }

    // Watch shared cancel flag in-line on every byte callback
    let stop_bytes = Arc::clone(&stop);
    let acc_bytes = Arc::clone(&processed_acc);
    let shared_addr = shared.map(|s| s as *const SharedProgress as usize);

    let progress = Progress {
        on_bytes: Box::new(move |n| {
            acc_bytes.fetch_add(n, Ordering::Relaxed);
            if let Some(addr) = shared_addr {
                let sp = unsafe { &*(addr as *const SharedProgress) };
                sp.processed_bytes.fetch_add(n, Ordering::Relaxed);
                if sp.is_cancelled() {
                    stop_bytes.store(true, Ordering::Relaxed);
                }
            }
        }),
        on_commit: Box::new(|_| {}),
    };

    // Also poll cancel flag in a lightweight helper thread so blocked I/O sees it immediately
    let watcher_done = Arc::new(AtomicBool::new(false));
    let watcher_flag = Arc::clone(&watcher_done);
    let stop_watch = Arc::clone(&stop);
    let watcher = shared_addr.map(|addr| {
        std::thread::spawn(move || {
            while !watcher_flag.load(Ordering::Relaxed) {
                let sp = unsafe { &*(addr as *const SharedProgress) };
                if sp.is_cancelled() {
                    stop_watch.store(true, Ordering::Relaxed);
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
        })
    });

    let outcome = Run {
        job,
        journal,
        paths,
        stop: &stop,
        progress,
        keep_free: req.keep_free_bytes,
    }
    .execute();

    watcher_done.store(true, Ordering::Relaxed);
    if let Some(handle) = watcher {
        let _ = handle.join();
    }

    let outcome = outcome?;
    match outcome {
        Outcome::Paused => {
            let mut committed_bytes = already_bytes
                .saturating_add(processed_acc.load(Ordering::Relaxed))
                .min(total_bytes);
            let mut remaining_entry_count = entry_count;
            let mut completed_entries = Vec::new();
            if let Ok((_, recheck_paths)) = session::locate(&archive_path)
                && let Ok(State::Resume(rem_job, rem_journal)) = session::open(
                    &primary,
                    &recheck_paths,
                    Output::Named(output_for_recheck),
                    only.as_deref(),
                    false,
                    req.password.as_deref(),
                    &reads,
                )
            {
                let rem_bytes = rem_job.remaining_size();
                let rem_orig = rem_journal.total_size.max(rem_bytes).max(total_bytes);
                committed_bytes = rem_orig.saturating_sub(rem_bytes);
                remaining_entry_count = rem_job.units.iter().map(|u| u.items.len()).sum();
                let remaining_set: std::collections::HashSet<String> = rem_job
                    .units
                    .iter()
                    .flat_map(|u| u.items.iter())
                    .map(|item| item.path.to_string_lossy().replace('\\', "/"))
                    .collect();
                completed_entries = before_entries
                    .into_iter()
                    .filter(|(p, _)| !remaining_set.contains(p))
                    .map(|(path, size_bytes)| CompletedEntryDto { path, size_bytes })
                    .collect();
            }
            Ok(ExtractOutcome::Done(ExtractResult {
                status: "paused",
                format: format_name,
                primary_path: clean_path(&primary),
                output_dir: clean_path(&out_dir),
                processed_bytes: committed_bytes,
                total_bytes,
                resumed_from_bytes: already_bytes,
                entry_count,
                warning: None,
                damaged_count: 0,
                completed_entries,
                remaining_entry_count,
            }))
        }
        Outcome::Finished(fin) => Ok(ExtractOutcome::Done(ExtractResult {
            status: "completed",
            format: format_name,
            primary_path: clean_path(&primary),
            output_dir: clean_path(&out_dir),
            processed_bytes: total_bytes,
            total_bytes,
            resumed_from_bytes: already_bytes,
            entry_count,
            warning: fin.notice(),
            damaged_count: fin.damaged.len(),
            completed_entries: before_entries
                .into_iter()
                .map(|(path, size_bytes)| CompletedEntryDto { path, size_bytes })
                .collect(),
            remaining_entry_count: 0,
        })),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreRequest {
    archive_path: String,
    output_dir: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RestoreResult {
    archive_path: String,
    format: String,
    entries_restored: usize,
    output_dir: String,
    kept: bool,
}

#[unsafe(no_mangle)]
pub extern "C" fn fasto_archive_restore(req_ptr: *const c_char) -> *mut c_char {
    let raw = match unsafe { read_c_str(req_ptr) } {
        Ok(s) => s,
        Err(e) => return err_json("invalid_args", e, None),
    };
    let req: RestoreRequest = match serde_json::from_str(&raw) {
        Ok(r) => r,
        Err(e) => return err_json("invalid_args", format!("invalid JSON: {e}"), None),
    };
    let res = std::panic::catch_unwind(|| {
        let archive = PathBuf::from(&req.archive_path);
        let output = req
            .output_dir
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(PathBuf::from);
        crate::restore::restore(&archive, output.as_deref())
    });
    match res {
        Ok(Ok(r)) => ok_json(RestoreResult {
            archive_path: clean_path(&r.archive),
            format: r.format.to_string(),
            entries_restored: r.entries,
            output_dir: clean_path(&r.output),
            kept: r.kept,
        }),
        Ok(Err(e)) => err_json(classify_error(&e), format!("{e:#}"), None),
        Err(_) => err_json("panic", "unexpected native panic while restoring archive", None),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PackRequest {
    source_paths: Vec<String>,
    output_path: String,
    #[serde(default = "default_level")]
    compression_level: u32,
    #[serde(default)]
    keep_free_bytes: u64,
}

fn default_level() -> u32 {
    6
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PackResult {
    output_path: String,
    archive_size_bytes: u64,
    input_bytes: u64,
    files: u64,
    folders: u64,
    links: u64,
}

#[unsafe(no_mangle)]
pub extern "C" fn fasto_archive_pack(req_ptr: *const c_char, progress_ptr: *mut u8) -> *mut c_char {
    let raw = match unsafe { read_c_str(req_ptr) } {
        Ok(s) => s,
        Err(e) => return err_json("invalid_args", e, None),
    };
    let req: PackRequest = match serde_json::from_str(&raw) {
        Ok(r) => r,
        Err(e) => return err_json("invalid_args", format!("invalid JSON: {e}"), None),
    };
    let shared = unsafe { SharedProgress::from_ptr(progress_ptr) };
    let result = std::panic::catch_unwind(|| pack_impl(req, shared));
    match result {
        Ok(Ok(data)) => ok_json(data),
        Ok(Err(e)) => {
            if e.is::<pack::Stopped>() || shared.is_some_and(SharedProgress::is_cancelled) {
                err_json("cancelled", "compression cancelled", None)
            } else {
                err_json(classify_error(&e), format!("{e:#}"), None)
            }
        }
        Err(_) => err_json("panic", "unexpected native panic while creating archive", None),
    }
}

fn pack_impl(req: PackRequest, shared: Option<&SharedProgress>) -> Result<PackResult> {
    let sources: Vec<PathBuf> = req.source_paths.iter().map(PathBuf::from).collect();
    let archive = PathBuf::from(&req.output_path);
    let method = if req.compression_level == 0 {
        Method::Store
    } else {
        Method::Deflate(req.compression_level.clamp(1, 9))
    };
    let plan = pack::plan_sources(&sources, &archive, method)?;
    if plan.needed.saturating_add(req.keep_free_bytes) > plan.available {
        anyhow::bail!(
            "not enough free space to create archive (need {} bytes, {} bytes available)",
            plan.needed.saturating_add(req.keep_free_bytes),
            plan.available
        );
    }

    let stop = Arc::new(AtomicBool::new(false));
    if let Some(sp) = shared {
        sp.stage_code.store(3, Ordering::Relaxed);
        sp.total_bytes.store(plan.bytes, Ordering::Relaxed);
        sp.processed_bytes.store(0, Ordering::Relaxed);
    }

    let shared_addr = shared.map(|s| s as *const SharedProgress as usize);
    let watcher_done = Arc::new(AtomicBool::new(false));
    let watcher_flag = Arc::clone(&watcher_done);
    let stop_watch = Arc::clone(&stop);
    let watcher = shared_addr.map(|addr| {
        std::thread::spawn(move || {
            while !watcher_flag.load(Ordering::Relaxed) {
                let sp = unsafe { &*(addr as *const SharedProgress) };
                if sp.is_cancelled() {
                    stop_watch.store(true, Ordering::Relaxed);
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
        })
    });

    let mut on_read = |n: u64| {
        if let Some(addr) = shared_addr {
            let sp = unsafe { &*(addr as *const SharedProgress) };
            sp.processed_bytes.fetch_add(n, Ordering::Relaxed);
            if sp.is_cancelled() {
                stop.store(true, Ordering::Relaxed);
            }
        }
    };

    let res = pack::pack(&plan, method, &stop, &mut on_read);
    watcher_done.store(true, Ordering::Relaxed);
    if let Some(handle) = watcher {
        let _ = handle.join();
    }

    let archive_size = res?;
    Ok(PackResult {
        output_path: clean_path(&plan.archive),
        archive_size_bytes: archive_size,
        input_bytes: plan.bytes,
        files: plan.files,
        folders: plan.folders,
        links: plan.links,
    })
}
