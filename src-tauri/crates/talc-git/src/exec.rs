//! 进程封装：静默调用 `git`、解析 porcelain 输出、校验用户输入。

use std::path::Path;
use std::process::{Command, Output};
use std::sync::{Mutex, MutexGuard};

use talc_core::{codes, AppError, Result};

// ── serialization ─────────────────────────────────────────────────────────

/// 写操作串行化：连点两个按钮时第二个排队，而不是撞上 `index.lock`。
static OPS: Mutex<()> = Mutex::new(());

pub(super) fn exclusive() -> MutexGuard<'static, ()> {
    OPS.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

// ── input validation ──────────────────────────────────────────────────────

/// 仓库相对路径：拒绝绝对路径、`..`、反斜杠与以 `-` 开头的项（会被 git 当选项）。
pub(super) fn valid_path(path: &str) -> Result<()> {
    // 未跟踪目录在 porcelain 里带尾斜杠（`drafts/`），校验前先去掉。
    let trimmed = path.trim_end_matches('/');
    let bad = trimmed.is_empty()
        || path.starts_with('-')
        || path.starts_with('/')
        || path.contains('\\')
        || trimmed
            .split('/')
            .any(|part| part.is_empty() || part == ".." || part == ".");
    if bad {
        return Err(AppError::new(
            codes::GIT_BAD_PATH,
            format!("bad path: {path}"),
        ));
    }
    Ok(())
}

/// 分支名走 `git check-ref-format --branch`，规则与 git 自己完全一致。
pub(super) fn valid_branch(root: &Path, name: &str) -> Result<()> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.starts_with('-') {
        return Err(AppError::new(
            codes::GIT_BAD_NAME,
            format!("bad branch: {name}"),
        ));
    }
    let output = spawn(root, &["check-ref-format", "--branch", trimmed])?;
    if !output.status.success() {
        return Err(AppError::new(
            codes::GIT_BAD_NAME,
            format!("bad branch: {name}"),
        ));
    }
    Ok(())
}

/// 标签名同样走 `check-ref-format`，按 `refs/tags/<name>` 校验。
pub(super) fn valid_tag(root: &Path, name: &str) -> Result<()> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.starts_with('-') {
        return Err(AppError::new(
            codes::GIT_BAD_NAME,
            format!("bad tag: {name}"),
        ));
    }
    let full = format!("refs/tags/{trimmed}");
    let output = spawn(root, &["check-ref-format", &full])?;
    if !output.status.success() {
        return Err(AppError::new(
            codes::GIT_BAD_NAME,
            format!("bad tag: {name}"),
        ));
    }
    Ok(())
}

pub(super) fn valid_remote(name: &str) -> Result<()> {
    let ok = !name.is_empty()
        && !name.starts_with('-')
        && name
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-'));
    if !ok {
        return Err(AppError::new(
            codes::GIT_BAD_NAME,
            format!("bad remote: {name}"),
        ));
    }
    Ok(())
}

/// 引用 / 提交标识：拒绝空串与以 `-` 开头的项（会被 git 当成选项）。
pub(super) fn valid_refspec(spec: &str) -> Result<()> {
    if spec.trim().is_empty() || spec.starts_with('-') || spec.contains('\0') {
        return Err(AppError::new(
            codes::GIT_BAD_NAME,
            format!("bad reference: {spec}"),
        ));
    }
    Ok(())
}

/// `git rev-parse --verify --quiet <spec>`，取不到返回 `None`。
pub(super) fn rev_parse(root: &Path, spec: &str) -> Option<String> {
    run(root, &["rev-parse", "--verify", "--quiet", spec])
        .ok()
        .map(|text| text.trim().to_string())
        .filter(|text| !text.is_empty())
}

// ── process plumbing ──────────────────────────────────────────────────────

/// Run git with the flags that keep it quiet and out of the index lock path.
pub(super) fn command(root: &Path, args: &[&str]) -> Command {
    let mut command = talc_core::process::command("git");
    command
        .arg("-C")
        .arg(root)
        // No pager, no colour, no signature checks, no optional index lock:
        // the panel refreshes after every save and must never block the editor.
        .arg("--no-pager")
        .arg("-c")
        .arg("core.quotepath=false")
        .arg("-c")
        .arg("log.showSignature=false")
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C.UTF-8");

    command
}

pub(super) fn spawn(root: &Path, args: &[&str]) -> Result<Output> {
    command(root, args)
        .output()
        .map_err(|err| AppError::io(codes::GIT_MISSING, &err))
}

pub(super) fn failure(output: &Output) -> AppError {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    AppError::new(
        codes::GIT_FAILED,
        if stderr.is_empty() {
            "git failed".to_string()
        } else {
            stderr
        },
    )
}

pub(super) fn run(root: &Path, args: &[&str]) -> Result<String> {
    let output = spawn(root, args)?;
    if !output.status.success() {
        return Err(failure(&output));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

/// Same as `run`, but with NUL-separated output so paths with spaces or CJK
/// characters survive without quoting.
pub(super) fn run_z(root: &Path, args: &[&str]) -> Result<Vec<String>> {
    let raw = run(root, args)?;
    Ok(raw
        .split('\0')
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect())
}

pub(super) fn parse_tracking(rest: &str) -> (String, String, u32, u32) {
    // `## No commits yet on main` and `## HEAD (no branch)` are the two shapes
    // that are not `<branch>...<upstream>`.
    if let Some(name) = rest.strip_prefix("No commits yet on ") {
        return (name.to_string(), String::new(), 0, 0);
    }
    if rest.starts_with("HEAD (no branch)") {
        return ("HEAD".to_string(), String::new(), 0, 0);
    }

    let head = rest.split(' ').next().unwrap_or(rest);
    let branch = head.split("...").next().unwrap_or(head).to_string();
    let upstream = match head.split_once("...") {
        Some((_, tail)) => tail.to_string(),
        None => String::new(),
    };
    let mut ahead = 0;
    let mut behind = 0;

    if let (Some(start), true) = (rest.find('['), rest.ends_with(']')) {
        for part in rest[start + 1..rest.len() - 1].split(',') {
            let part = part.trim();
            if let Some(value) = part.strip_prefix("ahead ") {
                ahead = value.parse().unwrap_or(0);
            } else if let Some(value) = part.strip_prefix("behind ") {
                behind = value.parse().unwrap_or(0);
            }
        }
    }

    (branch, upstream, ahead, behind)
}

pub(super) fn unquote_path(raw: &str) -> String {
    if raw.len() >= 2 && raw.starts_with('"') && raw.ends_with('"') {
        raw[1..raw.len() - 1]
            .replace("\\\"", "\"")
            .replace("\\\\", "\\")
    } else {
        raw.to_string()
    }
}
