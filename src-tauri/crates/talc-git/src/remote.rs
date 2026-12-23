//! 远端操作：获取、拉取、推送、同步与远程增删。

use std::path::Path;

use talc_core::{codes, AppError, Result};

use crate::exec::{exclusive, rev_parse, spawn, valid_remote};
use crate::model::GitOutcome;
use crate::outcome::{self, blocked, finish};

fn remote_names(root: &Path) -> Vec<String> {
    crate::repo::open(root)
        .map(|repo| crate::repo::remote_names(&repo))
        .unwrap_or_default()
}

fn push_locked(root: &Path, force: bool, before: Option<&str>) -> Result<GitOutcome> {
    let repo = crate::repo::open(root)?;
    let track = crate::repo::tracking(&repo);
    if track.detached {
        return Ok(blocked(
            codes::GIT_DETACHED_HEAD,
            "git.hintDetached",
            Vec::new(),
        ));
    }
    let mut args: Vec<String> = vec!["push".to_string()];
    if force {
        args.push("--force-with-lease".to_string());
    }
    if track.upstream.is_empty() {
        let remotes = remote_names(root);
        let remote = if remotes.iter().any(|name| name == "origin") {
            "origin".to_string()
        } else {
            remotes.first().cloned().unwrap_or_default()
        };
        if remote.is_empty() {
            return Ok(blocked(
                codes::GIT_REMOTE_MISSING,
                "git.hintNoRemote",
                Vec::new(),
            ));
        }
        args.push("-u".to_string());
        args.push(remote);
        args.push(track.branch.clone());
    }
    let borrowed: Vec<&str> = args.iter().map(String::as_str).collect();
    let output = spawn(root, &borrowed)?;
    Ok(finish(
        root,
        before,
        &output,
        &outcome::combined(&output),
    ))
}

fn pull_locked(root: &Path, strategy: Option<&str>, before: Option<&str>) -> Result<GitOutcome> {
    let flag = match strategy.unwrap_or("merge") {
        "rebase" => "--rebase",
        "ff-only" => "--ff-only",
        _ => "--no-rebase",
    };
    let output = spawn(root, &["-c", "core.editor=true", "pull", flag])?;
    Ok(finish(
        root,
        before,
        &output,
        &outcome::combined(&output),
    ))
}

/// 推送。没有上游时自动发布到 `origin`（或第一个远程）并设置上游；
/// 非快进不自动强推，由界面确认后带 `--force-with-lease` 重试。
pub fn push(root: &Path, force: bool) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    push_locked(root, force, before.as_deref())
}

pub fn pull(root: &Path, strategy: Option<&str>) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    pull_locked(root, strategy, before.as_deref())
}

/// 同步 = 先拉取，成功后再推送。
pub fn sync(root: &Path) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    let pulled = pull_locked(root, None, before.as_deref())?;
    if pulled.kind != "done" {
        return Ok(pulled);
    }
    push_locked(root, false, before.as_deref())
}

pub fn fetch(root: &Path, remote: Option<&str>, prune: bool) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    let mut args: Vec<&str> = vec!["fetch"];
    match remote.map(str::trim).filter(|name| !name.is_empty()) {
        Some(name) => {
            valid_remote(name)?;
            args.push(name);
        }
        None => args.push("--all"),
    }
    if prune {
        args.push("--prune");
    }
    let output = spawn(root, &args)?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}

pub fn remote_add(root: &Path, name: &str, url: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_remote(name)?;
    let url = url.trim();
    if url.is_empty() || url.starts_with('-') {
        return Err(AppError::new(codes::GIT_BAD_NAME, "bad remote url"));
    }
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["remote", "add", name, url])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}

pub fn remote_remove(root: &Path, name: &str) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_remote(name)?;
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["remote", "remove", name])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}
