//! 进程封装：静默调用 `git`、解析 porcelain 输出。

use std::path::Path;
use std::process::{Command, Output};

use talc_core::{codes, AppError, Result};

// ── process plumbing ──────────────────────────────────────────────────────

/// Run git with the flags that keep it quiet and out of the index lock path.
pub(super) fn command(root: &Path, args: &[&str]) -> Command {
    let mut command = Command::new("git");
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

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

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
