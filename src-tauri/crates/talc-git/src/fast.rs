//! Read-only git paths through libgit2.
//!
//! Spawning `git` costs 45–55 ms on Windows before it does any work; the panel
//! needs status, history and diffs on every save, so those reads go through
//! libgit2 in-process. Anything that writes, talks to a remote, or must honour
//! the user's credential helpers, hooks, LFS or `insteadOf` configuration still
//! goes through the system binary — see docs/adr/0003-git-strategy.md.
//!
//! Correctness notes that cost a debugging session if ignored:
//!
//! * `update_index(false)` — libgit2 refreshes the index by default, which is a
//!   write. The panel refreshes after every save and must never lock the index.
//! * status codes are rebuilt by hand: porcelain's two columns are what the UI
//!   splits on, and libgit2 reports flags rather than columns.
//! * `diff.print` hands content lines *without* their `+`/`-`/space prefix.

use std::path::Path;

use git2::{
    BranchType, DiffFindOptions, DiffFormat, DiffOptions, Repository, Sort, Status, StatusOptions,
};
use talc_core::{codes, AppError, Result};

use crate::{Branch, Change, Commit, RepoStatus};

fn fail(err: git2::Error) -> AppError {
    AppError::new(codes::GIT_FAILED, err.message().to_string())
}

fn open(root: &Path) -> Result<Repository> {
    Repository::open(root).map_err(fail)
}

fn slash(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// `YYYY-MM-DD` in the commit's own timezone, matching `--date=short`.
fn short_date(seconds: i64, offset_minutes: i32) -> String {
    let shifted = seconds + i64::from(offset_minutes) * 60;
    let days = shifted.div_euclid(86_400);
    // Howard Hinnant's civil_from_days, no chrono dependency for one format.
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

/// One column of porcelain output: blank for "unchanged".
fn column(flag: bool, letter: char) -> String {
    if flag {
        letter.to_string()
    } else {
        String::new()
    }
}

fn classify(flags: Status) -> (String, String, String, bool) {
    if flags.contains(Status::CONFLICTED) {
        return ("UU".to_string(), "U".to_string(), "U".to_string(), true);
    }
    if flags.contains(Status::WT_NEW) {
        // Porcelain prints `??` and no column is "staged".
        return ("??".to_string(), "?".to_string(), "?".to_string(), false);
    }

    let index = if flags.contains(Status::INDEX_NEW) {
        column(true, 'A')
    } else if flags.contains(Status::INDEX_MODIFIED) {
        column(true, 'M')
    } else if flags.contains(Status::INDEX_DELETED) {
        column(true, 'D')
    } else if flags.contains(Status::INDEX_RENAMED) {
        column(true, 'R')
    } else if flags.contains(Status::INDEX_TYPECHANGE) {
        column(true, 'T')
    } else {
        String::new()
    };

    let work = if flags.contains(Status::WT_MODIFIED) {
        column(true, 'M')
    } else if flags.contains(Status::WT_DELETED) {
        column(true, 'D')
    } else if flags.contains(Status::WT_RENAMED) {
        column(true, 'R')
    } else if flags.contains(Status::WT_TYPECHANGE) {
        column(true, 'T')
    } else {
        String::new()
    };

    let code = format!(
        "{}{}",
        if index.is_empty() { " " } else { &index },
        if work.is_empty() { " " } else { &work }
    );
    (code, index, work, false)
}

/// 重命名的两个路径。libgit2 的 `entry.path()` 在重命名时给的是**旧**路径，
/// 而 porcelain 给的是新路径 + 一条 origin 记录——不换过来，列表里就会显示
/// 一个已经不存在的老文件名。
fn rename_paths(entry: &git2::StatusEntry<'_>, flags: Status) -> Option<(String, String)> {
    let delta = if flags.contains(Status::INDEX_RENAMED) {
        entry.head_to_index()
    } else if flags.contains(Status::WT_RENAMED) {
        entry.index_to_workdir()
    } else {
        None
    }?;
    let new = delta.new_file().path().map(slash)?;
    let old = delta.old_file().path().map(slash)?;
    Some((new, old))
}

/// Branch, upstream and divergence. Detached HEAD reports `HEAD`; a repository
/// without commits reports the branch its HEAD points at.
fn tracking(repo: &Repository) -> (String, String, u32, u32) {
    let Ok(head) = repo.head() else {
        let name = repo
            .find_reference("HEAD")
            .ok()
            .and_then(|reference| reference.symbolic_target().map(str::to_string))
            .and_then(|target| target.strip_prefix("refs/heads/").map(str::to_string))
            .unwrap_or_else(|| "—".to_string());
        return (name, String::new(), 0, 0);
    };

    if !head.is_branch() {
        return ("HEAD".to_string(), String::new(), 0, 0);
    }
    let branch = head.shorthand().unwrap_or("HEAD").to_string();
    let Ok(local) = repo.find_branch(&branch, BranchType::Local) else {
        return (branch, String::new(), 0, 0);
    };
    let Ok(upstream) = local.upstream() else {
        return (branch, String::new(), 0, 0);
    };
    let name = upstream.name().ok().flatten().unwrap_or("").to_string();

    let mut ahead = 0;
    let mut behind = 0;
    if let (Some(local_id), Some(remote_id)) = (local.get().target(), upstream.get().target()) {
        if let Ok((a, b)) = repo.graph_ahead_behind(local_id, remote_id) {
            ahead = a as u32;
            behind = b as u32;
        }
    }
    (branch, name, ahead, behind)
}

pub fn status(root: &Path) -> Result<RepoStatus> {
    let repo = open(root)?;
    let mut opts = StatusOptions::new();
    opts.include_untracked(true)
        .recurse_untracked_dirs(false)
        .include_ignored(false)
        .include_unmodified(false)
        .exclude_submodules(true)
        .renames_head_to_index(true)
        .renames_index_to_workdir(true)
        // never write: the panel polls this after every save
        .update_index(false);

    let statuses = repo.statuses(Some(&mut opts)).map_err(fail)?;
    let mut changes = Vec::with_capacity(statuses.len());
    for entry in statuses.iter() {
        let Some(path) = entry.path() else { continue };
        let flags = entry.status();
        if flags.contains(Status::IGNORED) || flags.is_empty() {
            continue;
        }
        let (code, staged, worktree, conflicted) = classify(flags);
        let (path, origin) = match rename_paths(&entry, flags) {
            Some((new, old)) => (new, Some(old)),
            None => (path.replace('\\', "/"), None),
        };
        changes.push(Change {
            path,
            code,
            staged,
            worktree,
            origin,
            conflicted,
        });
    }

    let (branch, upstream, ahead, behind) = tracking(&repo);
    let conflicted = changes.iter().filter(|change| change.conflicted).count() as u32;
    Ok(RepoStatus {
        branch,
        ahead,
        behind,
        changes,
        upstream,
        merging: repo.state() == git2::RepositoryState::Merge,
        conflicted,
    })
}

/// Short names for every ref that points at a commit, keyed by commit id.
/// This is what `%D` prints in `git log`.
fn ref_map(repo: &Repository) -> std::collections::HashMap<git2::Oid, Vec<String>> {
    let mut out: std::collections::HashMap<git2::Oid, Vec<String>> =
        std::collections::HashMap::new();

    if let Ok(head) = repo.head() {
        if head.is_branch() {
            if let (Some(target), Some(name)) = (head.target(), head.shorthand()) {
                out.entry(target)
                    .or_default()
                    .push(format!("HEAD -> {name}"));
            }
        }
    }

    let Ok(references) = repo.references() else {
        return out;
    };
    for reference in references.flatten() {
        let Some(full) = reference.name() else {
            continue;
        };
        let Some(id) = reference.peel_to_commit().ok().map(|commit| commit.id()) else {
            continue;
        };
        let label = if let Some(rest) = full.strip_prefix("refs/heads/") {
            rest.to_string()
        } else if let Some(rest) = full.strip_prefix("refs/remotes/") {
            rest.to_string()
        } else if let Some(rest) = full.strip_prefix("refs/tags/") {
            format!("tag: {rest}")
        } else {
            continue;
        };
        out.entry(id).or_default().push(label);
    }
    out
}

fn commit_row(
    repo: &Repository,
    commit: &git2::Commit<'_>,
    refs: &std::collections::HashMap<git2::Oid, Vec<String>>,
) -> Commit {
    let id = commit.id();
    let short = repo
        .find_object(id, None)
        .and_then(|object| object.short_id())
        .ok()
        .and_then(|buf| buf.as_str().map(str::to_string))
        .unwrap_or_else(|| id.to_string()[..7].to_string());

    let time = commit.time();
    Commit {
        hash: id.to_string(),
        short,
        author: commit.author().name().unwrap_or("").to_string(),
        date: short_date(time.seconds(), time.offset_minutes()),
        time: time.seconds(),
        subject: commit.summary().unwrap_or("").to_string(),
        refs: refs
            .get(&id)
            .map(|list| list.join(", "))
            .unwrap_or_default(),
        parents: commit.parent_ids().map(|id| id.to_string()).collect(),
    }
}

pub fn log(root: &Path, limit: usize, skip: usize) -> Result<Vec<Commit>> {
    let repo = open(root)?;
    let refs = ref_map(&repo);
    let mut walk = repo.revwalk().map_err(fail)?;
    if walk.push_head().is_err() {
        // no commits yet: an empty history is the honest answer
        return Ok(Vec::new());
    }
    let _ = walk.set_sorting(Sort::TIME);

    let mut out = Vec::with_capacity(limit.min(500));
    for (index, oid) in walk.enumerate() {
        if out.len() >= limit {
            break;
        }
        if index < skip {
            continue;
        }
        let Ok(oid) = oid else { continue };
        let Ok(commit) = repo.find_commit(oid) else {
            continue;
        };
        out.push(commit_row(&repo, &commit, &refs));
    }
    Ok(out)
}

pub fn branches(root: &Path) -> Result<Vec<Branch>> {
    let repo = open(root)?;
    let current = repo
        .head()
        .ok()
        .filter(|head| head.is_branch())
        .and_then(|head| head.shorthand().map(str::to_string));

    let mut out: Vec<(i64, Branch)> = Vec::new();
    let Ok(references) = repo.references() else {
        return Ok(Vec::new());
    };
    for reference in references.flatten() {
        let Some(full) = reference.name() else {
            continue;
        };
        let remote = full.starts_with("refs/remotes/");
        if !remote && !full.starts_with("refs/heads/") {
            continue;
        }
        let short = full
            .strip_prefix("refs/heads/")
            .or_else(|| full.strip_prefix("refs/remotes/"))
            .unwrap_or(full);
        if short.ends_with("/HEAD") || short == "HEAD" {
            continue;
        }
        let Ok(commit) = reference.peel_to_commit() else {
            continue;
        };
        let time = commit.time();
        let upstream = if remote {
            String::new()
        } else {
            repo.find_branch(short, BranchType::Local)
                .and_then(|branch| branch.upstream())
                .ok()
                .and_then(|branch| branch.name().ok().flatten().map(str::to_string))
                .unwrap_or_default()
        };
        out.push((
            time.seconds(),
            Branch {
                name: short.to_string(),
                short: commit.id().to_string()[..7].to_string(),
                date: short_date(time.seconds(), time.offset_minutes()),
                subject: commit.summary().unwrap_or("").to_string(),
                current: !remote && current.as_deref() == Some(short),
                remote,
                upstream,
            },
        ));
    }
    out.sort_by_key(|a| std::cmp::Reverse(a.0));
    Ok(out.into_iter().map(|(_, branch)| branch).collect())
}

fn options(path: Option<&str>) -> DiffOptions {
    let mut opts = DiffOptions::new();
    opts.context_lines(3)
        .ignore_submodules(true)
        .include_typechange(true)
        .show_binary(false);
    if let Some(target) = path {
        opts.pathspec(target);
    }
    opts
}

fn render(mut diff: git2::Diff<'_>) -> Result<String> {
    let mut find = DiffFindOptions::new();
    find.renames(true);
    let _ = diff.find_similar(Some(&mut find));

    let mut out = String::new();
    diff.print(DiffFormat::Patch, |_delta, _hunk, line| {
        // content lines arrive without their prefix; headers arrive whole
        match line.origin() {
            '+' | '-' | ' ' => out.push(line.origin()),
            _ => {}
        }
        out.push_str(&String::from_utf8_lossy(line.content()));
        true
    })
    .map_err(fail)?;
    Ok(out)
}

/// An untracked file has no diff of its own; synthesise an all-added patch so
/// the panel can render it like any other change.
fn synth_untracked(root: &Path, target: &str) -> String {
    let full = root.join(target.replace('/', std::path::MAIN_SEPARATOR_STR));
    let Ok(text) = std::fs::read_to_string(&full) else {
        return String::new();
    };
    let lines: Vec<&str> = text.lines().collect();
    let mut out =
        format!("diff --git a/{target} b/{target}\nnew file\n--- /dev/null\n+++ b/{target}\n");
    out.push_str(&format!("@@ -0,0 +1,{} @@\n", lines.len()));
    for line in lines {
        out.push('+');
        out.push_str(line);
        out.push('\n');
    }
    out
}

pub fn diff(root: &Path, path: Option<&str>, staged: bool, commit: Option<&str>) -> Result<String> {
    let repo = open(root)?;
    let mut opts = options(path);

    let raw = match commit {
        Some(reference) => {
            let object = repo.revparse_single(reference).map_err(fail)?;
            let commit = object.peel_to_commit().map_err(fail)?;
            let tree = commit.tree().map_err(fail)?;
            let parent = commit.parent(0).ok().and_then(|parent| parent.tree().ok());
            repo.diff_tree_to_tree(parent.as_ref(), Some(&tree), Some(&mut opts))
        }
        None if staged => {
            let head = repo.head().ok().and_then(|head| head.peel_to_tree().ok());
            let index = repo.index().map_err(fail)?;
            repo.diff_tree_to_index(head.as_ref(), Some(&index), Some(&mut opts))
        }
        None => {
            let index = repo.index().map_err(fail)?;
            repo.diff_index_to_workdir(Some(&index), Some(&mut opts))
        }
    }
    .map_err(fail)?;

    let text = render(raw)?;
    if text.trim().is_empty() {
        if let (None, Some(target)) = (commit, path) {
            return Ok(synth_untracked(root, target));
        }
    }
    Ok(text)
}
