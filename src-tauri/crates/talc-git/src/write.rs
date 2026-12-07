//! 写路径：暂存、丢弃、提交、推送。

use std::path::Path;

use talc_core::{codes, AppError, Result};

use crate::exec::run;

// ── staging ───────────────────────────────────────────────────────────────

pub fn stage(root: &Path, paths: &[String]) -> Result<()> {
    if paths.is_empty() {
        return Ok(());
    }
    let mut args: Vec<&str> = vec!["add", "--"];
    args.extend(paths.iter().map(String::as_str));
    run(root, &args).map(|_| ())
}

pub fn unstage(root: &Path, paths: &[String]) -> Result<()> {
    if paths.is_empty() {
        return Ok(());
    }
    let mut args: Vec<&str> = vec!["restore", "--staged", "--"];
    args.extend(paths.iter().map(String::as_str));
    run(root, &args).map(|_| ())
}

/// Throw away worktree edits. Untracked files are removed from disk.
pub fn discard(root: &Path, paths: &[String]) -> Result<()> {
    for path in paths {
        let full = root.join(path.replace('/', std::path::MAIN_SEPARATOR_STR));
        let tracked = run(root, &["ls-files", "--error-unmatch", "--", path]).is_ok();
        if tracked {
            run(root, &["restore", "--worktree", "--", path])?;
        } else if full.is_file() {
            std::fs::remove_file(&full)
                .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
        }
    }
    Ok(())
}

pub fn commit(root: &Path, message: &str, paths: &[String]) -> Result<()> {
    if message.trim().is_empty() {
        return Err(AppError::new(
            codes::GIT_EMPTY_MESSAGE,
            "commit message is empty",
        ));
    }
    if paths.is_empty() {
        run(root, &["add", "-A"])?;
    } else {
        stage(root, paths)?;
    }
    run(root, &["commit", "-m", message])?;
    Ok(())
}

pub fn push(root: &Path) -> Result<()> {
    run(root, &["push"]).map(|_| ())
}
