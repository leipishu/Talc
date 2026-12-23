//! 分支、检出、合并、变基、拣选、还原、进行中操作与冲突处理。

use std::path::Path;

use git2::BranchType;
use talc_core::{codes, AppError, Result};

use crate::exec::{exclusive, rev_parse, run, run_z, spawn, valid_branch, valid_refspec};
use crate::model::GitOutcome;
use crate::outcome::{self, blocked, finish};

pub(super) fn conflicted_paths(root: &Path) -> Vec<String> {
    run_z(root, &["diff", "--name-only", "--diff-filter=U", "-z"]).unwrap_or_default()
}

fn combined_text(output: &std::process::Output) -> String {
    outcome::combined(output)
}

/// 切到某个引用。`allow_stash` 为真时先自动暂存再切换（界面在用户确认后传 true）。
///
/// 远程分支（`origin/feat`）在没有同名本地分支时创建追踪分支；
/// 工作区改动会挡路且未允许暂存时返回 `blocked(git.local_changes)`。
pub fn checkout(root: &Path, reference: &str, allow_stash: bool) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(reference)?;
    let repo = crate::repo::open(root)?;
    let before = rev_parse(root, "HEAD");
    let local_exists = repo.find_branch(reference, BranchType::Local).is_ok();
    let remote_exists = !local_exists && repo.find_branch(reference, BranchType::Remote).is_ok();

    let mut stashed = false;
    if allow_stash {
        let dirty = crate::status::status(root)
            .map(|status| !status.changes.is_empty())
            .unwrap_or(false);
        if dirty {
            let stash = spawn(root, &["stash", "push", "-m", "talc: 切换前自动暂存"])?;
            if !stash.status.success() {
                return Ok(outcome::from_output(&stash));
            }
            stashed = true;
        }
    }

    let local_name = reference
        .split_once('/')
        .map(|(_, rest)| rest.to_string())
        .unwrap_or_else(|| reference.to_string());
    let output = if remote_exists {
        spawn(root, &["checkout", "-b", &local_name, "--track", reference])?
    } else {
        spawn(root, &["checkout", reference])?
    };

    if output.status.success() {
        return Ok(finish(
            root,
            before.as_deref(),
            &output,
            &combined_text(&output),
        ));
    }

    if stashed {
        let _ = spawn(root, &["stash", "pop"]);
    }
    let text = combined_text(&output);
    let blocked_by_changes = text.contains("would be overwritten")
        || text.contains("local changes to the following files")
        || text.contains("Please commit your changes or stash them");
    if blocked_by_changes && !allow_stash {
        let files = crate::status::status(root)
            .map(|status| {
                status
                    .changes
                    .into_iter()
                    .map(|change| change.path)
                    .collect()
            })
            .unwrap_or_default();
        return Ok(blocked(
            codes::GIT_LOCAL_CHANGES,
            "git.hintLocalChanges",
            files,
        ));
    }
    Ok(finish(root, before.as_deref(), &output, ""))
}

pub fn create_branch(
    root: &Path,
    name: &str,
    start_point: Option<&str>,
    checkout: bool,
) -> Result<GitOutcome> {
    let _guard = exclusive();
    let name = name.trim();
    valid_branch(root, name)?;
    if let Some(start) = start_point {
        if !start.trim().is_empty() {
            valid_refspec(start)?;
        }
    }
    let start = start_point.map(str::trim).filter(|value| !value.is_empty());
    let before = rev_parse(root, "HEAD");
    let mut args: Vec<&str> = if checkout {
        vec!["checkout", "-b", name]
    } else {
        vec!["branch", name]
    };
    if let Some(start) = start {
        args.push(start);
    }
    let output = spawn(root, &args)?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

pub fn rename_branch(root: &Path, old: &str, new: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(old)?;
    valid_branch(root, new)?;
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["branch", "-m", old, new.trim()])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

/// 删除分支。本地未合并时先返回 `blocked(git.branch_unmerged)`，界面确认后传 `force = true`。
pub fn delete_branch(root: &Path, name: &str, remote: bool, force: bool) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(name)?;
    let before = rev_parse(root, "HEAD");
    let output = if remote {
        let Some((remote_name, branch)) = name.split_once('/') else {
            return Err(AppError::new(
                codes::GIT_BAD_NAME,
                format!("bad remote branch: {name}"),
            ));
        };
        crate::exec::valid_remote(remote_name)?;
        spawn(root, &["push", remote_name, "--delete", branch])?
    } else if force {
        spawn(root, &["branch", "-D", name])?
    } else {
        spawn(root, &["branch", "-d", name])?
    };
    if !output.status.success() && !remote && !force {
        let text = combined_text(&output);
        if text.contains("not fully merged") {
            return Ok(blocked(
                codes::GIT_BRANCH_UNMERGED,
                "git.hintBranchUnmerged",
                Vec::new(),
            ));
        }
    }
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

pub fn set_upstream(root: &Path, name: &str, upstream: Option<&str>) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(name)?;
    let before = rev_parse(root, "HEAD");
    let output = match upstream {
        Some(upstream) if !upstream.trim().is_empty() => {
            valid_refspec(upstream)?;
            let flag = format!("--set-upstream-to={}", upstream.trim());
            spawn(root, &["branch", &flag, name])?
        }
        _ => spawn(root, &["branch", "--unset-upstream", name])?,
    };
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

pub fn merge(root: &Path, reference: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(reference)?;
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["merge", "--no-edit", reference])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

pub fn rebase(root: &Path, onto: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(onto)?;
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["rebase", onto])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

pub fn cherry_pick(root: &Path, hash: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(hash)?;
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["cherry-pick", hash])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

pub fn revert(root: &Path, hash: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(hash)?;
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["revert", "--no-edit", hash])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

/// 继续 / 跳过 / 中止进行中的操作。没有进行中的操作时返回 `failed`。
pub fn operation(root: &Path, action: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    let repo = crate::repo::open(root)?;
    let Some(state) = crate::repo::operation(&repo) else {
        return Ok(outcome::failed(
            codes::GIT_FAILED,
            "",
            "no operation in progress",
        ));
    };
    let command = match state.kind.as_str() {
        "merge" => "merge",
        "rebase" => "rebase",
        "cherry-pick" => "cherry-pick",
        "revert" => "revert",
        other => {
            return Err(AppError::new(
                codes::GIT_FAILED,
                format!("unknown operation: {other}"),
            ))
        }
    };
    let flag = match action {
        "continue" => "--continue",
        "abort" => "--abort",
        "skip" if state.kind != "merge" => "--skip",
        other => {
            return Err(AppError::new(
                codes::GIT_BAD_SIDE,
                format!("unknown action: {other}"),
            ))
        }
    };
    let before = rev_parse(root, "HEAD");
    // 合并与拣选/还原的 continue 本质是完成一次提交：`commit --no-edit` 直接用现成的提交信息，
    // 不拉起编辑器，也不依赖 shell（无控制台的 GUI 进程里拉起编辑器最容易出意外）。
    let output = match (state.kind.as_str(), action) {
        ("merge" | "cherry-pick" | "revert", "continue") => spawn(root, &["commit", "--no-edit"])?,
        _ => spawn(root, &["-c", "core.editor=true", command, flag])?,
    };
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &combined_text(&output),
    ))
}

/// 冲突处理：`ours` / `theirs` 取一边，`both` 两侧内容按当前→传入顺序拼接，
/// `mark` 只把已手动改好的文件标记为已解决（暂存）。
pub fn resolve(root: &Path, path: &str, side: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    crate::exec::valid_path(path)?;
    let before = rev_parse(root, "HEAD");
    let ws = crate::repo::workspace(root)?;
    let repo_path = ws.to_repo(path);
    let cli_path = ws.cli_path(path);
    match side {
        "ours" | "theirs" => {
            let flag = if side == "ours" { "--ours" } else { "--theirs" };
            run(root, &["checkout", flag, "--", &cli_path])?;
            let output = spawn(root, &["add", "--", &cli_path])?;
            Ok(finish(root, before.as_deref(), &output, ""))
        }
        "both" => {
            let full = ws
                .workdir
                .join(repo_path.replace('/', std::path::MAIN_SEPARATOR_STR));
            let ours = spawn(root, &["show", &format!(":2:{repo_path}")])?;
            let theirs = spawn(root, &["show", &format!(":3:{repo_path}")])?;
            let mut merged = Vec::new();
            if ours.status.success() {
                merged.extend_from_slice(&ours.stdout);
                if !merged.ends_with(b"\n") {
                    merged.push(b'\n');
                }
            }
            if theirs.status.success() {
                merged.extend_from_slice(&theirs.stdout);
            }
            if merged.is_empty() {
                return Ok(outcome::failed(
                    codes::GIT_FAILED,
                    "",
                    "no conflict stages found",
                ));
            }
            if let Some(parent) = full.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            std::fs::write(&full, merged)
                .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
            let output = spawn(root, &["add", "--", &cli_path])?;
            Ok(finish(root, before.as_deref(), &output, ""))
        }
        "mark" => {
            let output = spawn(root, &["add", "--", &cli_path])?;
            Ok(finish(root, before.as_deref(), &output, ""))
        }
        other => Err(AppError::new(
            codes::GIT_BAD_SIDE,
            format!("unknown resolution side: {other}"),
        )),
    }
}
