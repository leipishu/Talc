//! 标签：创建（轻量 / 附注）、删除本地或远端、推送到远端。

use std::path::Path;

use talc_core::{codes, Result};

use crate::exec::{exclusive, rev_parse, spawn, valid_refspec, valid_remote, valid_tag};
use crate::model::GitOutcome;
use crate::outcome::{self, blocked, finish};

fn default_remote(root: &Path) -> String {
    let remotes = crate::repo::open(root)
        .map(|repo| crate::repo::remote_names(&repo))
        .unwrap_or_default();
    if remotes.iter().any(|name| name == "origin") {
        "origin".to_string()
    } else {
        remotes.first().cloned().unwrap_or_default()
    }
}

pub fn tag_create(
    root: &Path,
    name: &str,
    target: Option<&str>,
    message: Option<&str>,
) -> Result<GitOutcome> {
    let _guard = exclusive();
    let name = name.trim();
    valid_tag(root, name)?;
    let target = target.map(str::trim).filter(|value| !value.is_empty());
    if let Some(target) = target {
        valid_refspec(target)?;
    }
    let before = rev_parse(root, "HEAD");
    let mut args: Vec<&str> = vec!["tag"];
    let message = message.map(str::trim).filter(|value| !value.is_empty());
    if let Some(message) = message {
        args.push("-a");
        args.push("-m");
        args.push(message);
    }
    args.push(name);
    if let Some(target) = target {
        args.push(target);
    }
    let output = spawn(root, &args)?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}

pub fn tag_delete(root: &Path, name: &str, remote: Option<&str>) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(name)?;
    let before = rev_parse(root, "HEAD");
    let output = match remote.map(str::trim).filter(|value| !value.is_empty()) {
        Some(remote) => {
            valid_remote(remote)?;
            spawn(
                root,
                &["push", remote, "--delete", &format!("refs/tags/{name}")],
            )?
        }
        None => spawn(root, &["tag", "-d", name])?,
    };
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}

pub fn tag_push(root: &Path, name: &str, remote: Option<&str>) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_refspec(name)?;
    let remote = match remote.map(str::trim).filter(|value| !value.is_empty()) {
        Some(remote) => {
            valid_remote(remote)?;
            remote.to_string()
        }
        None => default_remote(root),
    };
    if remote.is_empty() {
        return Ok(blocked(
            codes::GIT_REMOTE_MISSING,
            "git.hintNoRemote",
            Vec::new(),
        ));
    }
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["push", &remote, &format!("refs/tags/{name}")])?;
    Ok(finish(
        root,
        before.as_deref(),
        &output,
        &outcome::combined(&output),
    ))
}
