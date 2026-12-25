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

use std::collections::HashMap;
use std::path::Path;

use git2::{
    DiffFindOptions, DiffFormat, DiffOptions, Oid, Repository, Sort, Status, StatusOptions,
};
use talc_core::{codes, AppError, Result};

use crate::diff_text::synth_untracked;
use crate::model::{Change, Commit, RefLabel, RepoStatus};
use crate::repo::{operation, tracking};

fn fail(err: git2::Error) -> AppError {
    AppError::new(codes::GIT_FAILED, err.message().to_string())
}

fn open(root: &Path) -> Result<Repository> {
    crate::repo::open(root)
}

/// `YYYY-MM-DD` in the commit's own timezone, matching `--date=short`.
pub(super) fn short_date(seconds: i64, offset_minutes: i32) -> String {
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
    let new = delta
        .new_file()
        .path()
        .map(|path| path.to_string_lossy().replace('\\', "/"))?;
    let old = delta
        .old_file()
        .path()
        .map(|path| path.to_string_lossy().replace('\\', "/"))?;
    Some((new, old))
}

pub fn status(root: &Path) -> Result<RepoStatus> {
    let ws = crate::repo::workspace(root)?;
    let repo = &ws.repo;
    let mut opts = StatusOptions::new();
    opts.include_untracked(true)
        // 嵌套库根：整个库目录在父仓库里可能都是未跟踪的，必须展开到文件级，
        // 否则只会看到一条 `blog/`（换算成库相对路径就是空串，被丢掉后什么都不显示）。
        .recurse_untracked_dirs(!ws.prefix.is_empty())
        .include_ignored(false)
        .include_unmodified(false)
        .exclude_submodules(false)
        .renames_head_to_index(true)
        .renames_index_to_workdir(true)
        // never write: the panel polls this after every save
        .update_index(false);

    let statuses = repo.statuses(Some(&mut opts)).map_err(fail)?;
    let mut changes = Vec::with_capacity(statuses.len());
    for entry in statuses.iter() {
        let Ok(path) = entry.path() else { continue };
        let flags = entry.status();
        if flags.contains(Status::IGNORED) || flags.is_empty() {
            continue;
        }
        let (code, staged, worktree, conflicted) = classify(flags);
        let (repo_path, origin) = match rename_paths(&entry, flags) {
            Some((new, old)) => (new, Some(old)),
            None => (path.replace('\\', "/"), None),
        };
        // 库根是仓库子目录时只保留库内的改动，路径换回库相对路径
        let Some(local_path) = ws.to_vault(&repo_path).filter(|path| !path.is_empty()) else {
            continue;
        };
        let origin = origin.and_then(|old| ws.to_vault(&old));
        changes.push(Change {
            path: local_path,
            code,
            staged,
            worktree,
            origin,
            conflicted,
        });
    }

    let track = tracking(repo);
    let operation = operation(repo);
    let conflicted = changes.iter().filter(|change| change.conflicted).count() as u32;
    let merging = operation
        .as_ref()
        .is_some_and(|state| state.kind == "merge");
    Ok(RepoStatus {
        branch: track.branch,
        ahead: track.ahead,
        behind: track.behind,
        changes,
        upstream: track.upstream,
        merging,
        conflicted,
        detached: track.detached,
        operation,
        submodules: crate::submodule::list(&ws),
    })
}

fn label_rank(label: &RefLabel) -> u8 {
    match label.kind.as_str() {
        "head" => 0,
        "local" => 1,
        "remote" => 2,
        _ => 3,
    }
}

/// 每个提交上挂着的引用徽章（相当于 `%D`，但带类型与 HEAD 标记）。
pub(super) fn ref_map(repo: &Repository) -> HashMap<Oid, Vec<RefLabel>> {
    let mut out: HashMap<Oid, Vec<RefLabel>> = HashMap::new();
    let head = repo.head().ok();
    let head_branch = head
        .as_ref()
        .filter(|head| head.is_branch())
        .and_then(|head| head.shorthand().ok().map(str::to_string));
    let detached = head
        .as_ref()
        .filter(|head| !head.is_branch())
        .and_then(|head| head.target());

    if let Ok(references) = repo.references() {
        for reference in references.flatten() {
            let Ok(full) = reference.name() else { continue };
            let (kind, name) = if let Some(rest) = full.strip_prefix("refs/heads/") {
                ("local", rest.to_string())
            } else if let Some(rest) = full.strip_prefix("refs/remotes/") {
                if rest.ends_with("/HEAD") {
                    continue;
                }
                ("remote", rest.to_string())
            } else if let Some(rest) = full.strip_prefix("refs/tags/") {
                ("tag", rest.to_string())
            } else {
                continue;
            };
            let Some(id) = reference.peel_to_commit().ok().map(|commit| commit.id()) else {
                continue;
            };
            let is_head = kind == "local" && head_branch.as_deref() == Some(name.as_str());
            out.entry(id).or_default().push(RefLabel {
                name,
                kind: kind.to_string(),
                is_head,
            });
        }
    }
    if let Some(id) = detached {
        out.entry(id).or_default().push(RefLabel {
            name: "HEAD".to_string(),
            kind: "head".to_string(),
            is_head: true,
        });
    }
    for labels in out.values_mut() {
        labels.sort_by(|a, b| {
            label_rank(a)
                .cmp(&label_rank(b))
                .then_with(|| a.name.cmp(&b.name))
        });
    }
    out
}

/// `labels` → `%D` 风格的展示串：`HEAD -> main, origin/main, tag: v1`。
fn labels_text(labels: &[RefLabel]) -> String {
    labels
        .iter()
        .map(|label| {
            if label.kind == "tag" {
                format!("tag: {}", label.name)
            } else if label.is_head && label.kind == "local" {
                format!("HEAD -> {}", label.name)
            } else {
                label.name.clone()
            }
        })
        .collect::<Vec<_>>()
        .join(", ")
}

pub(super) fn commit_row(
    repo: &Repository,
    commit: &git2::Commit<'_>,
    refs: &HashMap<Oid, Vec<RefLabel>>,
) -> Commit {
    let id = commit.id();
    let labels = refs.get(&id).cloned().unwrap_or_default();
    let time = commit.time();
    Commit {
        hash: id.to_string(),
        short: crate::repo::short_oid(repo, id),
        author: commit.author().name().unwrap_or("").to_string(),
        date: short_date(time.seconds(), time.offset_minutes()),
        time: time.seconds(),
        subject: commit.summary().ok().flatten().unwrap_or("").to_string(),
        refs: labels_text(&labels),
        parents: commit.parent_ids().map(|id| id.to_string()).collect(),
        labels,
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
fn options(path: Option<&str>) -> DiffOptions {
    let mut opts = DiffOptions::new();
    opts.context_lines(3)
        .ignore_submodules(false)
        .include_typechange(true)
        .show_binary(false);
    if let Some(target) = path {
        opts.pathspec(target);
    }
    opts
}

pub(super) fn render_diff(mut diff: git2::Diff<'_>) -> Result<String> {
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

pub fn diff(root: &Path, path: Option<&str>, staged: bool, commit: Option<&str>) -> Result<String> {
    let ws = crate::repo::workspace(root)?;
    let repo = &ws.repo;
    // 工作区差异的路径是库相对的；指定提交的差异按仓库相对路径（提交详情列出的是仓库文件）
    let mapped = if commit.is_some() {
        path.map(str::to_string)
    } else {
        path.map(|target| ws.to_repo(target))
    };
    let mut opts = options(mapped.as_deref());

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

    let text = render_diff(raw)?;
    if text.trim().is_empty() {
        if let (None, Some(target)) = (commit, path) {
            // 干净文件、已全部暂存的文件 diff 也是空的：只有真正未跟踪的文件
            // 才补一份全新增，否则整个文件会被画成一片绿。
            let repo_path = ws.to_repo(target);
            let untracked = repo
                .status_file(Path::new(&repo_path))
                .map(|status| status.contains(Status::WT_NEW))
                .unwrap_or(false);
            if untracked {
                return Ok(synth_untracked(root, target));
            }
        }
    }
    Ok(text)
}
