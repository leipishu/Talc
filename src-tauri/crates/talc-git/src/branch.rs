//! 分支、检出、合并与冲突处理。

use std::path::Path;

use talc_core::{codes, AppError, Result};

use crate::exec::{failure, run, run_z, spawn};
use crate::fast;
use crate::model::{Branch, MergeOutcome};

pub fn branches(root: &Path) -> Result<Vec<Branch>> {
    fast::branches(root).or_else(|_| branches_cli(root))
}

// ── branches, checkout, merge ─────────────────────────────────────────────

fn branches_cli(root: &Path) -> Result<Vec<Branch>> {
    let raw = run(
        root,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname)%1f%(refname:short)%1f%(objectname:short)%1f%(committerdate:short)%1f%(contents:subject)%1f%(HEAD)%1f%(upstream:short)",
            "refs/heads",
            "refs/remotes",
        ],
    )?;

    let mut out = Vec::new();
    for line in raw.lines() {
        let mut fields = line.split('\u{1f}');
        let full_ref = fields.next().unwrap_or("");
        let name = fields.next().unwrap_or("").to_string();
        if name.is_empty() || name.ends_with("/HEAD") {
            continue;
        }
        let short = fields.next().unwrap_or("").to_string();
        let date = fields.next().unwrap_or("").to_string();
        let subject = fields.next().unwrap_or("").to_string();
        let current = fields.next().unwrap_or("") == "*";
        let upstream = fields.next().unwrap_or("").to_string();
        out.push(Branch {
            remote: full_ref.starts_with("refs/remotes/"),
            name,
            short,
            date,
            subject,
            current,
            upstream,
        });
    }
    Ok(out)
}

pub fn checkout(root: &Path, reference: &str) -> Result<()> {
    run(root, &["checkout", reference]).map(|_| ())
}

pub fn create_branch(root: &Path, name: &str) -> Result<()> {
    run(root, &["checkout", "-b", name]).map(|_| ())
}

pub fn fetch(root: &Path) -> Result<()> {
    run(root, &["fetch", "--all", "--prune"]).map(|_| ())
}

pub(super) fn conflicted_paths(root: &Path) -> Vec<String> {
    run_z(root, &["diff", "--name-only", "--diff-filter=U", "-z"]).unwrap_or_default()
}

/// `git merge`, classified. A conflict is not an error: the panel has to show
/// the affected files, so it comes back as a normal outcome.
pub fn merge(root: &Path, reference: &str) -> Result<MergeOutcome> {
    let before = rev_parse(root, "HEAD").unwrap_or_default();
    let output = spawn(root, &["merge", "--no-edit", reference])?;
    let message = String::from_utf8_lossy(&output.stdout).trim().to_string();

    if output.status.success() {
        let after = rev_parse(root, "HEAD").unwrap_or_default();
        let kind = if message.contains("Already up to date") {
            "up-to-date"
        } else if message.contains("Fast-forward") {
            "fast-forward"
        } else if before == after {
            "up-to-date"
        } else {
            "merged"
        };
        return Ok(MergeOutcome {
            kind: kind.to_string(),
            conflicts: Vec::new(),
            message,
        });
    }

    let conflicts = conflicted_paths(root);
    if !conflicts.is_empty() {
        return Ok(MergeOutcome {
            kind: "conflict".to_string(),
            conflicts,
            message,
        });
    }

    Err(failure(&output))
}

pub fn merge_abort(root: &Path) -> Result<()> {
    run(root, &["merge", "--abort"]).map(|_| ())
}

/// Take one side of a conflicted file and stage it.
pub fn resolve(root: &Path, path: &str, side: &str) -> Result<()> {
    let flag = match side {
        "ours" => "--ours",
        "theirs" => "--theirs",
        other => {
            return Err(AppError::new(
                codes::GIT_BAD_SIDE,
                format!("unknown resolution side: {other}"),
            ))
        }
    };
    run(root, &["checkout", flag, "--", path])?;
    run(root, &["add", "--", path]).map(|_| ())
}

pub(super) fn rev_parse(root: &Path, reference: &str) -> Result<String> {
    Ok(run(root, &["rev-parse", reference])?.trim().to_string())
}
