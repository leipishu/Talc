//! 写路径：暂存、丢弃、提交、撤销上次提交、重置。

use std::path::Path;

use talc_core::{codes, AppError, Result};

use crate::exec::{exclusive, rev_parse, run, spawn, valid_path, valid_refspec};
use crate::model::GitOutcome;
use crate::outcome::{self, blocked, done, finish};

pub fn stage(root: &Path, paths: &[String]) -> Result<GitOutcome> {
    let _guard = exclusive();
    for path in paths {
        valid_path(path)?;
    }
    if paths.is_empty() {
        return Ok(done("", Vec::new(), crate::repo::operation_of(root)));
    }
    let before = rev_parse(root, "HEAD");
    let ws = crate::repo::workspace(root)?;
    let mapped: Vec<String> = paths.iter().map(|path| ws.cli_path(path)).collect();
    let mut args: Vec<&str> = vec!["add", "--"];
    args.extend(mapped.iter().map(String::as_str));
    let output = spawn(root, &args)?;
    Ok(finish(root, before.as_deref(), &output, ""))
}

/// 取消暂存。无 HEAD（新仓库还没提交过）时 `restore --staged` 会失败，改用 `rm --cached`。
pub fn unstage(root: &Path, paths: &[String]) -> Result<GitOutcome> {
    let _guard = exclusive();
    for path in paths {
        valid_path(path)?;
    }
    if paths.is_empty() {
        return Ok(done("", Vec::new(), crate::repo::operation_of(root)));
    }
    let before = rev_parse(root, "HEAD");
    let ws = crate::repo::workspace(root)?;
    let mapped: Vec<String> = paths.iter().map(|path| ws.cli_path(path)).collect();
    let mut args: Vec<&str> = if before.is_some() {
        vec!["restore", "--staged", "--"]
    } else {
        vec!["rm", "--cached", "-r", "-q", "--"]
    };
    args.extend(mapped.iter().map(String::as_str));
    let output = spawn(root, &args)?;
    Ok(finish(root, before.as_deref(), &output, ""))
}

/// 丢弃改动：已跟踪文件恢复到 HEAD（无 HEAD 时从暂存区移除），
/// 未跟踪文件与目录移入库的回收站，不再直接删盘。
pub fn discard(root: &Path, vault_root: &Path, paths: &[String]) -> Result<GitOutcome> {
    let _guard = exclusive();
    for path in paths {
        valid_path(path)?;
    }
    let ws = crate::repo::workspace(root)?;
    let before = rev_parse(root, "HEAD");
    for path in paths {
        let repo_path = ws.cli_path(path);
        let tracked = run(root, &["ls-files", "--error-unmatch", "--", &repo_path]).is_ok();
        if tracked {
            if before.is_some() {
                run(root, &["checkout", "HEAD", "--", &repo_path])?;
            } else {
                run(root, &["rm", "--cached", "-q", "--", &repo_path])?;
            }
            continue;
        }
        let full = ws
            .workdir
            .join(ws.to_repo(path).replace('/', std::path::MAIN_SEPARATOR_STR));
        if full.exists() {
            talc_vault::trash_path(vault_root, &full)?;
        }
    }
    Ok(done("", paths.to_vec(), crate::repo::operation_of(root)))
}

/// 提交。`stage_all` 为真时先 `add -A`；暂存区为空且非 amend 时返回 `blocked`，
/// 由界面询问"暂存全部并提交"，不再静默把未跟踪文件一起提交。
pub fn commit(root: &Path, message: &str, amend: bool, stage_all: bool) -> Result<GitOutcome> {
    let _guard = exclusive();
    if message.trim().is_empty() {
        return Err(AppError::new(
            codes::GIT_EMPTY_MESSAGE,
            "commit message is empty",
        ));
    }
    let _repo = crate::repo::open(root)?;
    if crate::repo::identity(root)?.is_none() {
        return Ok(outcome::failed(
            codes::GIT_IDENTITY_MISSING,
            "git.hintIdentity",
            "",
        ));
    }
    let before = rev_parse(root, "HEAD");
    if stage_all {
        run(root, &["add", "-A"])?;
    }
    let mut args: Vec<&str> = vec!["commit", "-m", message];
    if amend {
        args.push("--amend");
    }
    let output = spawn(root, &args)?;
    if !output.status.success() && !amend && !stage_all {
        let text = outcome::combined(&output);
        if text.contains("nothing to commit") || text.contains("no changes added to commit") {
            return Ok(blocked(codes::GIT_NOTHING_TO_COMMIT, "", Vec::new()));
        }
    }
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}

/// 撤销上次提交：改动退回暂存区（`reset --soft HEAD~1`）。
pub fn undo_last_commit(root: &Path) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["reset", "--soft", "HEAD~1"])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}

pub fn reset(root: &Path, reference: &str, mode: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(reference)?;
    let flag = match mode {
        "soft" => "--soft",
        "mixed" => "--mixed",
        "hard" => "--hard",
        other => {
            return Err(AppError::new(
                codes::GIT_BAD_SIDE,
                format!("unknown reset mode: {other}"),
            ))
        }
    };
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["reset", flag, reference])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}
