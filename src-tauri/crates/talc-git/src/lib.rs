//! Git integration.
//!
//! Everything goes through the system `git` binary rather than libgit2. That
//! keeps credential helpers, hooks, SSH agents, LFS and `insteadOf` working
//! exactly as the user configured them. See docs/adr/0003-git-strategy.md
//!
//! Two things matter for responsiveness here:
//!
//! * every spawn is expensive on Windows (~35-50 ms of process creation before
//!   git does any work), so the panel-facing calls batch independent commands
//!   into one round trip and run them on separate threads;
//! * `git log` output only changes when HEAD moves, so it is cached against the
//!   mtime of `.git/HEAD` — opening the history tab a second time spawns
//!   nothing at all.

pub mod diff;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::{Mutex, OnceLock};
use std::time::SystemTime;

use serde::Serialize;
use talc_core::{AppError, Result};

pub use diff::Diff;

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
    /// Original path for renames and copies.
    pub origin: Option<String>,
    /// `git diff --diff-filter=U` says this path has conflict markers.
    pub conflicted: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Commit {
    pub hash: String,
    pub short: String,
    pub author: String,
    /// `%ad` with `--date=short`.
    pub date: String,
    /// Unix timestamp, used for grouping in the UI.
    pub time: i64,
    pub subject: String,
    /// `%D`: branch and tag decorations, comma separated.
    pub refs: String,
    pub parents: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RepoStatus {
    pub branch: String,
    pub ahead: u32,
    pub behind: u32,
    pub changes: Vec<Change>,
    /// Tracking branch, empty when the branch has no upstream.
    pub upstream: String,
    /// A merge is in progress (`.git/MERGE_HEAD` exists).
    pub merging: bool,
    pub conflicted: u32,
}

/// Everything the panel needs for its first paint, in one IPC call.
#[derive(Debug, Clone, Serialize)]
pub struct Snapshot {
    pub status: RepoStatus,
    pub log: Vec<Commit>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Branch {
    pub name: String,
    pub short: String,
    pub date: String,
    pub subject: String,
    pub current: bool,
    pub remote: bool,
    pub upstream: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileStat {
    pub path: String,
    /// `M` | `A` | `D` | `R` | `C`
    pub status: String,
    pub add: u32,
    pub del: u32,
    pub binary: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CommitDetail {
    pub hash: String,
    pub short: String,
    pub author: String,
    pub email: String,
    pub date: String,
    pub subject: String,
    pub body: String,
    pub parents: Vec<String>,
    pub refs: String,
    pub files: Vec<FileStat>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MergeOutcome {
    /// `up-to-date` | `fast-forward` | `merged` | `conflict`
    pub kind: String,
    pub conflicts: Vec<String>,
    /// git's own summary text, shown when there is nothing more specific.
    pub message: String,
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

// ── process plumbing ──────────────────────────────────────────────────────

/// Run git with the flags that keep it quiet and out of the index lock path.
fn command(root: &Path, args: &[&str]) -> Command {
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

fn spawn(root: &Path, args: &[&str]) -> Result<Output> {
    command(root, args)
        .output()
        .map_err(|err| AppError::io("git.missing", &err))
}

fn failure(output: &Output) -> AppError {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    AppError::new(
        "git.failed",
        if stderr.is_empty() {
            "git failed".to_string()
        } else {
            stderr
        },
    )
}

fn run(root: &Path, args: &[&str]) -> Result<String> {
    let output = spawn(root, args)?;
    if !output.status.success() {
        return Err(failure(&output));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

/// Same as `run`, but with NUL-separated output so paths with spaces or CJK
/// characters survive without quoting.
fn run_z(root: &Path, args: &[&str]) -> Result<Vec<String>> {
    let raw = run(root, args)?;
    Ok(raw
        .split('\0')
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect())
}

fn parse_tracking(rest: &str) -> (String, String, u32, u32) {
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

fn unquote_path(raw: &str) -> String {
    if raw.len() >= 2 && raw.starts_with('"') && raw.ends_with('"') {
        raw[1..raw.len() - 1].replace("\\\"", "\"").replace("\\\\", "\\")
    } else {
        raw.to_string()
    }
}

pub fn status(root: &Path) -> Result<RepoStatus> {
    let parts = run_z(root, &["status", "--porcelain=v1", "-b", "-z"])?;

    let mut branch = String::from("—");
    let mut upstream = String::new();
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
            upstream = parsed.1;
            ahead = parsed.2;
            behind = parsed.3;
            continue;
        }
        if entry.len() < 4 {
            continue;
        }

        let code = &entry[..2];
        let path = unquote_path(&entry[3..]);

        // Renames and copies carry the original path as the next record.
        let renamed = code.starts_with('R') || code.starts_with('C');
        let origin = if renamed && index < parts.len() {
            let original = unquote_path(&parts[index]);
            index += 1;
            Some(original)
        } else {
            None
        };

        let column = |value: Option<char>| match value {
            Some(' ') | None => String::new(),
            Some(other) => other.to_string(),
        };
        let conflicted = code == "UU" || code == "AA" || code == "DD" || code == "AU"
            || code == "UA" || code == "DU" || code == "UD";

        changes.push(Change {
            path,
            code: code.to_string(),
            staged: column(code.chars().next()),
            worktree: column(code.chars().nth(1)),
            origin,
            conflicted,
        });
    }

    let conflicted = changes.iter().filter(|change| change.conflicted).count() as u32;
    let merging = root.join(".git").join("MERGE_HEAD").exists();

    Ok(RepoStatus {
        branch,
        ahead,
        behind,
        changes,
        upstream,
        merging,
        conflicted,
    })
}

/// 最近的提交历史，新到旧。
pub fn log(root: &Path, limit: usize, skip: usize) -> Result<Vec<Commit>> {
    let count = format!("-{}", limit.clamp(1, 500));
    let skip = format!("--skip={skip}");
    let raw = run(
        root,
        &[
            "log",
            &count,
            &skip,
            "--date=short",
            "--pretty=format:%h%x1f%H%x1f%an%x1f%ad%x1f%at%x1f%s%x1f%D%x1f%P",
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
            let time = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
            let subject = parts.next().unwrap_or("").to_string();
            let refs = parts.next().unwrap_or("").to_string();
            let parents = parts
                .next()
                .unwrap_or("")
                .split(' ')
                .filter(|part| !part.is_empty())
                .map(str::to_string)
                .collect();
            Some(Commit {
                hash,
                short,
                author,
                date,
                time,
                subject,
                refs,
                parents,
            })
        })
        .collect())
}

// ── log cache ─────────────────────────────────────────────────────────────

type LogKey = (PathBuf, u128, usize, usize);
type LogCache = Mutex<HashMap<LogKey, Vec<Commit>>>;

fn log_cache() -> &'static LogCache {
    static CACHE: OnceLock<LogCache> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn head_stamp(root: &Path) -> u128 {
    // `.git/HEAD` changes on commit, checkout, merge and rebase — exactly the
    // operations that invalidate a log listing. Missing files yield 0.
    let head = root.join(".git").join("HEAD");
    std::fs::metadata(head)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(SystemTime::UNIX_EPOCH).ok())
        .map(|delta| delta.as_nanos())
        .unwrap_or(0)
}

/// Cached `log`. Falls back to an uncached run if the lock is poisoned.
pub fn log_cached(root: &Path, limit: usize, skip: usize) -> Result<Vec<Commit>> {
    let key: LogKey = (root.to_path_buf(), head_stamp(root), limit, skip);
    if let Ok(cache) = log_cache().lock() {
        if let Some(hit) = cache.get(&key) {
            return Ok(hit.clone());
        }
    }

    let fresh = log(root, limit, skip)?;
    if let Ok(mut cache) = log_cache().lock() {
        // The map only ever holds a handful of entries; drop anything stale
        // rather than growing without bound over a long session.
        if cache.len() > 8 {
            cache.clear();
        }
        cache.insert(key, fresh.clone());
    }
    Ok(fresh)
}

/// Status + log in one round trip. Both processes run on separate threads, so
/// the panel waits for the slower one instead of for their sum.
pub fn snapshot(root: &Path, limit: usize) -> Result<Snapshot> {
    let log_root = root.to_path_buf();
    let status = std::thread::scope(|scope| {
        let handle = scope.spawn(move || log_cached(&log_root, limit, 0));
        let status = status(root)?;
        let log = handle
            .join()
            .map_err(|_| AppError::new("git.failed", "log thread panicked"))??;
        Ok::<Snapshot, AppError>(Snapshot { status, log })
    })?;
    Ok(status)
}

// ── diffs ─────────────────────────────────────────────────────────────────

/// Unified diff of one path (or the whole tree when `path` is `None`).
///
/// `staged` compares HEAD with the index, otherwise the index with the
/// worktree — the same split `git status` shows in its two columns.
pub fn diff(root: &Path, path: Option<&str>, staged: bool, commit: Option<&str>) -> Result<String> {
    let mut args: Vec<&str> = vec!["diff", "--no-color", "--no-ext-diff", "-U3", "-M"];
    if staged {
        args.push("--cached");
    }
    if let Some(reference) = commit {
        // `<commit> --` shows what that commit changed.
        args = vec![
            "show",
            "--no-color",
            "--no-ext-diff",
            "-U3",
            "-M",
            "--format=",
            reference,
        ];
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

/// Structured version of [`diff`], ready to be laid out by the UI.
pub fn diff_parsed(
    root: &Path,
    path: Option<&str>,
    staged: bool,
    commit: Option<&str>,
) -> Result<Diff> {
    Ok(diff::parse(&diff(root, path, staged, commit)?))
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

// ── commit detail ─────────────────────────────────────────────────────────

/// `--numstat` collapses renames into `old => new` (or `dir/{a => b}.md`).
/// Only the destination matters for the file list.
fn final_segment(path: &str) -> String {
    if let Some((_, tail)) = path.rsplit_once(" => ") {
        return tail.trim().to_string();
    }
    if let (Some(open), Some(close)) = (path.find('{'), path.find('}')) {
        if open < close {
            let prefix = &path[..open];
            let inner = &path[open + 1..close];
            let suffix = &path[close + 1..];
            if let Some((_, tail)) = inner.split_once(" => ") {
                return format!("{prefix}{}{suffix}", tail.trim());
            }
        }
    }
    path.to_string()
}

fn split_numstat(raw: &str) -> Vec<(String, u32, u32, bool)> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let mut fields = line.splitn(3, '\t');
        let (Some(add), Some(del), Some(path)) = (fields.next(), fields.next(), fields.next())
        else {
            continue;
        };
        let binary = add == "-" || del == "-";
        out.push((
            final_segment(&unquote_path(path)),
            add.parse().unwrap_or(0),
            del.parse().unwrap_or(0),
            binary,
        ));
    }
    out
}

/// Full metadata, message body and per-file stats for one commit.
pub fn commit_detail(root: &Path, hash: &str) -> Result<CommitDetail> {
    let meta = run(
        root,
        &[
            "show",
            "--no-patch",
            "--date=short",
            "--pretty=format:%H%x1f%h%x1f%an%x1f%ae%x1f%ad%x1f%s%x1f%b%x1f%P%x1f%D",
            hash,
        ],
    )?;

    let mut fields = meta.split('\u{1f}');
    let full = fields.next().unwrap_or(hash).to_string();
    let short = fields.next().unwrap_or("").to_string();
    let author = fields.next().unwrap_or("").to_string();
    let email = fields.next().unwrap_or("").to_string();
    let date = fields.next().unwrap_or("").to_string();
    let subject = fields.next().unwrap_or("").to_string();
    let body = fields.next().unwrap_or("").trim().to_string();
    let parents = fields
        .next()
        .unwrap_or("")
        .split(' ')
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect();
    let refs = fields.next().unwrap_or("").to_string();

    // `--root` makes the first commit list its files too; `-M` keeps renames
    // as one row instead of a delete plus an add.
    let numstat = run(
        root,
        &["diff-tree", "--no-commit-id", "--numstat", "-r", "-M", "--root", &full],
    )?;
    let names = run(
        root,
        &[
            "diff-tree",
            "--no-commit-id",
            "--name-status",
            "-r",
            "-M",
            "--root",
            &full,
        ],
    )?;

    let statuses: HashMap<String, String> = names
        .lines()
        .filter_map(|line| {
            let mut fields = line.splitn(2, '\t');
            let code = fields.next()?;
            let path = unquote_path(fields.next()?);
            // Renames print `R100\told\tnew`; keep the destination path.
            let path = path.rsplit('\t').next().unwrap_or(&path).to_string();
            Some((path, code.chars().next().unwrap_or('M').to_string()))
        })
        .collect();

    let files = split_numstat(&numstat)
        .into_iter()
        .map(|(path, add, del, binary)| FileStat {
            status: statuses.get(&path).cloned().unwrap_or_else(|| "M".into()),
            path,
            add,
            del,
            binary,
        })
        .collect();

    Ok(CommitDetail {
        hash: full,
        short,
        author,
        email,
        date,
        subject,
        body,
        parents,
        refs,
        files,
    })
}

// ── branches, checkout, merge ─────────────────────────────────────────────

pub fn branches(root: &Path) -> Result<Vec<Branch>> {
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

fn conflicted_paths(root: &Path) -> Vec<String> {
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
                "git.bad_side",
                format!("unknown resolution side: {other}"),
            ))
        }
    };
    run(root, &["checkout", flag, "--", path])?;
    run(root, &["add", "--", path]).map(|_| ())
}

pub fn conflicts(root: &Path) -> Result<Vec<String>> {
    Ok(conflicted_paths(root))
}

fn rev_parse(root: &Path, reference: &str) -> Result<String> {
    Ok(run(root, &["rev-parse", reference])?.trim().to_string())
}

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

        let parsed = diff_parsed(&dir, Some("note.md"), false, None).unwrap();
        assert_eq!(parsed.add, 1);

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

    #[test]
    fn log_cache_matches_uncached() {
        let dir = seeded("cache");
        let direct = log(&dir, 10, 0).unwrap();
        let first = log_cached(&dir, 10, 0).unwrap();
        let second = log_cached(&dir, 10, 0).unwrap();
        assert_eq!(direct.len(), first.len());
        assert_eq!(first[0].hash, second[0].hash);
        assert_eq!(first[0].subject, "init");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn commit_detail_lists_files() {
        let dir = seeded("detail");
        fs::write(dir.join("note.md"), "# hi\nmore\n").unwrap();
        commit(&dir, "second", &[]).unwrap();
        let head = rev_parse(&dir, "HEAD").unwrap();
        let detail = commit_detail(&dir, &head).unwrap();
        assert_eq!(detail.subject, "second");
        assert_eq!(detail.files.len(), 1);
        assert_eq!(detail.files[0].status, "M");
        assert_eq!(detail.files[0].add, 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn branches_report_current() {
        let dir = seeded("branches");
        let list = branches(&dir).unwrap();
        assert!(list.iter().any(|branch| branch.current));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn merge_conflict_is_reported_not_thrown() {
        let dir = seeded("merge");
        run(&dir, &["checkout", "-q", "-b", "side"]).unwrap();
        fs::write(dir.join("note.md"), "# side\n").unwrap();
        commit(&dir, "side", &[]).unwrap();
        run(&dir, &["checkout", "-q", "-"]).unwrap();
        fs::write(dir.join("note.md"), "# main\n").unwrap();
        commit(&dir, "main", &[]).unwrap();

        let outcome = merge(&dir, "side").unwrap();
        assert_eq!(outcome.kind, "conflict");
        assert_eq!(outcome.conflicts, vec!["note.md".to_string()]);

        resolve(&dir, "note.md", "ours").unwrap();
        assert!(conflicts(&dir).unwrap().is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}
