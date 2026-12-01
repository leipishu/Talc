//! Git integration.
//!
//! Everything goes through the system `git` binary rather than libgit2. That
//! keeps credential helpers, hooks, SSH agents, LFS and `insteadOf` working
//! exactly as the user configured them. See docs/adr/0003-git-strategy.md

use std::path::Path;
use std::process::Command;

use serde::Serialize;
use talc_core::{AppError, Result};

#[derive(Debug, Clone, Serialize)]
pub struct Change {
    pub path: String,
    /// Porcelain status code, e.g. `M`, `??`, `A`.
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Commit {
    pub hash: String,
    pub short: String,
    pub author: String,
    pub date: String,
    pub subject: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RepoStatus {
    pub branch: String,
    pub ahead: u32,
    pub behind: u32,
    pub changes: Vec<Change>,
}

fn run(root: &Path, args: &[&str]) -> Result<String> {
    let mut command = Command::new("git");
    command.arg("-C").arg(root).args(args);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let output = command
        .output()
        .map_err(|err| AppError::io("git.missing", &err))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let detail = if stderr.is_empty() {
            "git failed".to_string()
        } else {
            stderr
        };
        return Err(AppError::new("git.failed", detail));
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

fn parse_tracking(rest: &str) -> (String, u32, u32) {
    let head = rest.split(' ').next().unwrap_or(rest);
    let branch = head.split("...").next().unwrap_or(head).to_string();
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

    (branch, ahead, behind)
}

pub fn status(root: &Path) -> Result<RepoStatus> {
    let raw = run(root, &["status", "--porcelain=v1", "-b"])?;

    let mut branch = String::from("—");
    let mut ahead = 0;
    let mut behind = 0;
    let mut changes = Vec::new();

    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            let parsed = parse_tracking(rest);
            branch = parsed.0;
            ahead = parsed.1;
            behind = parsed.2;
            continue;
        }
        let Some(code) = line.get(..2) else { continue };
        let Some(path) = line.get(3..) else { continue };
        changes.push(Change {
            path: path.to_string(),
            status: code.trim().to_string(),
        });
    }

    Ok(RepoStatus {
        branch,
        ahead,
        behind,
        changes,
    })
}

/// 最近的提交历史，新到旧。
pub fn log(root: &Path, limit: usize) -> Result<Vec<Commit>> {
    let count = format!("-{}", limit.clamp(1, 200));
    let raw = run(
        root,
        &[
            "log",
            &count,
            "--date=short",
            "--pretty=format:%h%x1f%H%x1f%an%x1f%ad%x1f%s",
        ],
    )?;

    Ok(raw
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\u{1f}');
            let short = parts.next()?.to_string();
            let hash = parts.next()?.to_string();
            let author = parts.next()?.to_string();
            let date = parts.next()?.to_string();
            let subject = parts.next().unwrap_or("").to_string();
            Some(Commit {
                hash,
                short,
                author,
                date,
                subject,
            })
        })
        .collect())
}

pub fn commit(root: &Path, message: &str) -> Result<()> {
    if message.trim().is_empty() {
        return Err(AppError::new(
            "git.empty_message",
            "commit message is empty",
        ));
    }
    run(root, &["add", "-A"])?;
    run(root, &["commit", "-m", message])?;
    Ok(())
}

pub fn push(root: &Path) -> Result<()> {
    run(root, &["push"]).map(|_| ())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-git-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn reports_failure_outside_repository() {
        let dir = sandbox("plain");
        let error = status(&dir).unwrap_err();
        assert_eq!(error.code, "git.failed");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn lists_untracked_files() {
        let dir = sandbox("repo");
        run(&dir, &["init", "-q"]).unwrap();
        fs::write(dir.join("note.md"), "# hi\n").unwrap();

        let repo = status(&dir).unwrap();
        assert!(repo.changes.iter().any(|change| change.path == "note.md"));
        assert_eq!(repo.changes[0].status, "??");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_empty_commit_message() {
        let dir = sandbox("empty");
        run(&dir, &["init", "-q"]).unwrap();
        assert_eq!(commit(&dir, "  ").unwrap_err().code, "git.empty_message");
        let _ = fs::remove_dir_all(&dir);
    }
}
