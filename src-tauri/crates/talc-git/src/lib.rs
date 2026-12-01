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
    /// Repo-relative path with `/` separators.
    pub path: String,
    /// Raw two-column porcelain code, e.g. `M `, ` M`, `??`, `R `.
    pub code: String,
    /// Index column: what is already staged.
    pub staged: String,
    /// Worktree column: what is not staged yet.
    pub worktree: String,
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

#[derive(Debug, Clone, Serialize)]
pub struct BlameLine {
    /// 1-based line number in the current file.
    pub line: usize,
    /// 这一行的原文（已去掉 diff 前缀）
    pub content: String,
    pub hash: String,
    pub short: String,
    pub author: String,
    pub date: String,
    pub summary: String,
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

/// Same as `run`, but with NUL-separated output so paths with spaces or CJK
/// characters survive without quoting.
fn run_z(root: &Path, args: &[&str]) -> Result<Vec<String>> {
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
        return Err(AppError::new(
            "git.failed",
            if stderr.is_empty() {
                "git failed".to_string()
            } else {
                stderr
            },
        ));
    }

    Ok(String::from_utf8_lossy(&output.stdout)
        .split('\0')
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect())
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
    let parts = run_z(root, &["status", "--porcelain=v1", "-b", "-z"])?;

    let mut branch = String::from("—");
    let mut ahead = 0;
    let mut behind = 0;
    let mut changes: Vec<Change> = Vec::new();

    let mut index = 0;
    while index < parts.len() {
        let entry = &parts[index];
        index += 1;

        if let Some(rest) = entry.strip_prefix("## ") {
            let parsed = parse_tracking(rest);
            branch = parsed.0;
            ahead = parsed.1;
            behind = parsed.2;
            continue;
        }
        if entry.len() < 4 {
            continue;
        }

        let code = &entry[..2];
        let path = entry[3..].to_string();

        // Renames and copies carry the original path as the next record.
        let renamed = code.starts_with('R') || code.starts_with('C');
        if renamed && index < parts.len() {
            index += 1;
        }

        let column = |value: Option<char>| match value {
            Some(' ') | None => String::new(),
            Some(other) => other.to_string(),
        };

        changes.push(Change {
            path,
            code: code.to_string(),
            staged: column(code.chars().next()),
            worktree: column(code.chars().nth(1)),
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

/// Unified diff of one path (or the whole tree when `path` is `None`).
///
/// `staged` compares HEAD with the index, otherwise the index with the
/// worktree — the same split `git status` shows in its two columns.
pub fn diff(root: &Path, path: Option<&str>, staged: bool, commit: Option<&str>) -> Result<String> {
    let mut args: Vec<&str> = vec!["diff", "--no-color", "--no-ext-diff", "-U3"];
    if staged {
        args.push("--cached");
    }
    if let Some(reference) = commit {
        // `<commit> --` shows what that commit changed.
        args = vec!["show", "--no-color", "--no-ext-diff", "-U3", "--format=", reference];
    }
    if let Some(target) = path {
        args.push("--");
        args.push(target);
    }

    let raw = run(root, &args)?;
    if !raw.trim().is_empty() || commit.is_some() {
        return Ok(raw);
    }

    // Untracked files never show up in `git diff`; synthesise an all-added
    // patch so the panel can render them like any other change.
    let Some(target) = path else {
        return Ok(raw);
    };
    let full = root.join(target.replace('/', std::path::MAIN_SEPARATOR_STR));
    let Ok(text) = std::fs::read_to_string(&full) else {
        return Ok(raw);
    };
    let mut out = format!("diff --git a/{target} b/{target}\nnew file\n--- /dev/null\n+++ b/{target}\n");
    let lines: Vec<&str> = text.lines().collect();
    out.push_str(&format!("@@ -0,0 +1,{} @@\n", lines.len()));
    for line in lines {
        out.push('+');
        out.push_str(line);
        out.push('\n');
    }
    Ok(out)
}

/// Line-by-line attribution for one file, newest format kept simple: only the
/// fields the panel renders are parsed.
pub fn blame(root: &Path, path: &str) -> Result<Vec<BlameLine>> {
    let raw = run(
        root,
        &["blame", "--line-porcelain", "--date=short", "--", path],
    )?;

    let mut out = Vec::new();
    let mut hash = String::new();
    let mut author = String::new();
    let mut date = String::new();
    let mut summary = String::new();
    let mut line = 0usize;

    for raw_line in raw.lines() {
        if let Some(text) = raw_line.strip_prefix('\t') {
            out.push(BlameLine {
                line,
                content: text.to_string(),
                short: hash.chars().take(7).collect(),
                hash: hash.clone(),
                author: author.clone(),
                date: date.clone(),
                summary: summary.clone(),
            });
            continue;
        }

        if raw_line.len() >= 40 && raw_line.chars().take(40).all(|c| c.is_ascii_hexdigit()) {
            let mut fields = raw_line.split(' ');
            hash = fields.next().unwrap_or_default().to_string();
            let _ = fields.next();
            line = fields
                .next()
                .and_then(|value| value.parse().ok())
                .unwrap_or(0);
            continue;
        }

        if let Some(value) = raw_line.strip_prefix("author ") {
            author = value.to_string();
        } else if let Some(value) = raw_line.strip_prefix("author-time ") {
            date = value.to_string();
        } else if let Some(value) = raw_line.strip_prefix("summary ") {
            summary = value.to_string();
        }
    }

    Ok(out)
}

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
            std::fs::remove_file(&full).map_err(|err| AppError::io("file.unwritable", &err))?;
        }
    }
    Ok(())
}

pub fn commit(root: &Path, message: &str, paths: &[String]) -> Result<()> {
    if message.trim().is_empty() {
        return Err(AppError::new(
            "git.empty_message",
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

    fn seeded(tag: &str) -> std::path::PathBuf {
        let dir = sandbox(tag);
        run(&dir, &["init", "-q"]).unwrap();
        run(&dir, &["config", "user.email", "t@example.com"]).unwrap();
        run(&dir, &["config", "user.name", "Talc"]).unwrap();
        run(&dir, &["config", "commit.gpgsign", "false"]).unwrap();
        fs::write(dir.join("note.md"), "# hi\n").unwrap();
        run(&dir, &["add", "-A"]).unwrap();
        run(&dir, &["commit", "-q", "-m", "init"]).unwrap();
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
        assert_eq!(repo.changes[0].code, "??");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn splits_staged_and_worktree_columns() {
        let dir = seeded("columns");
        fs::write(dir.join("note.md"), "# hi\nmore\n").unwrap();
        stage(&dir, &["note.md".to_string()]).unwrap();

        let repo = status(&dir).unwrap();
        let change = repo
            .changes
            .iter()
            .find(|item| item.path == "note.md")
            .unwrap();
        assert_eq!(change.staged, "M");
        assert_eq!(change.worktree, "");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn diffs_worktree_and_untracked() {
        let dir = seeded("diff");
        fs::write(dir.join("note.md"), "# hi\nchanged\n").unwrap();
        let patch = diff(&dir, Some("note.md"), false, None).unwrap();
        assert!(patch.contains("+changed"));

        fs::write(dir.join("fresh.md"), "a\nb\n").unwrap();
        let added = diff(&dir, Some("fresh.md"), false, None).unwrap();
        assert!(added.contains("+a") && added.contains("+b"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn blames_every_line() {
        let dir = seeded("blame");
        let lines = blame(&dir, "note.md").unwrap();
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].author, "Talc");
        assert_eq!(lines[0].content, "# hi");
        assert_eq!(lines[0].short.len(), 7);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unstage_and_discard_restore_state() {
        let dir = seeded("discard");
        fs::write(dir.join("note.md"), "# hi\nedit\n").unwrap();
        stage(&dir, &["note.md".to_string()]).unwrap();
        unstage(&dir, &["note.md".to_string()]).unwrap();
        discard(&dir, &["note.md".to_string()]).unwrap();
        // checkout 会按 core.autocrlf 还原换行，只比较内容
        let restored = fs::read_to_string(dir.join("note.md")).unwrap();
        assert!(restored.contains("# hi") && !restored.contains("edit"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_empty_commit_message() {
        let dir = sandbox("empty");
        run(&dir, &["init", "-q"]).unwrap();
        assert_eq!(
            commit(&dir, "  ", &[]).unwrap_err().code,
            "git.empty_message"
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
