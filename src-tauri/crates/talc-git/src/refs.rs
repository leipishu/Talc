//! 引用快照（分支 / 远程 / 标签 / 暂存）与两个引用之间的比较。

use std::path::Path;

use git2::{BranchType, Delta, Oid, Repository, Sort};
use talc_core::{codes, AppError, Result};

use crate::fast::{commit_row, ref_map, short_date};
use crate::model::{CompareResult, FileStat, RefInfo, RefSnapshot, RemoteInfo, StashInfo};
use crate::repo;

fn fail(err: git2::Error) -> AppError {
    AppError::new(codes::GIT_FAILED, err.message().to_string())
}

fn kind_rank(kind: &str) -> u8 {
    match kind {
        "local" => 0,
        "remote" => 1,
        _ => 2,
    }
}

fn stashes(repo: &Repository) -> Vec<StashInfo> {
    let mut out = Vec::new();
    if let Ok(reflog) = repo.reflog("refs/stash") {
        for (index, entry) in reflog.iter().enumerate() {
            let time = entry.committer().when();
            out.push(StashInfo {
                index: index as u32,
                message: entry
                    .message()
                    .ok()
                    .flatten()
                    .unwrap_or("")
                    .trim()
                    .to_string(),
                date: short_date(time.seconds(), time.offset_minutes()),
                time: time.seconds(),
            });
        }
    }
    out
}

fn remotes(repo: &Repository) -> Vec<RemoteInfo> {
    let mut out = Vec::new();
    for name in repo::remote_names(repo) {
        if let Ok(remote) = repo.find_remote(&name) {
            out.push(RemoteInfo {
                name,
                url: remote.url().unwrap_or("").to_string(),
                push_url: remote
                    .pushurl()
                    .ok()
                    .flatten()
                    .unwrap_or("")
                    .to_string(),
            });
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

fn local_ref(repo: &Repository, name: &str, commit: &git2::Commit<'_>) -> (String, u32, u32) {
    let Ok(branch) = repo.find_branch(name, BranchType::Local) else {
        return (String::new(), 0, 0);
    };
    let Ok(upstream) = branch.upstream() else {
        return (String::new(), 0, 0);
    };
    let upstream_name = upstream.name().ok().flatten().unwrap_or("").to_string();
    let mut ahead = 0;
    let mut behind = 0;
    if let Some(target) = upstream.get().target() {
        if let Ok((a, b)) = repo.graph_ahead_behind(commit.id(), target) {
            ahead = a as u32;
            behind = b as u32;
        }
    }
    (upstream_name, ahead, behind)
}

/// 一次遍历给出全部本地分支、远程分支、标签、远程与暂存。
pub fn refs(root: &Path) -> Result<RefSnapshot> {
    let repo = repo::open(root)?;
    let track = repo::tracking(&repo);
    let mut out: Vec<RefInfo> = Vec::new();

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
            let Ok(commit) = reference.peel_to_commit() else {
                continue;
            };
            let time = commit.time();
            let (upstream, ahead, behind) = if kind == "local" {
                local_ref(&repo, &name, &commit)
            } else {
                (String::new(), 0, 0)
            };
            let remote_name = if kind == "remote" {
                name.split('/').next().unwrap_or("").to_string()
            } else {
                String::new()
            };
            let tag_kind = if kind == "tag" {
                if reference.peel(git2::ObjectType::Tag).is_ok() {
                    "annotated"
                } else {
                    "lightweight"
                }
            } else {
                ""
            };
            out.push(RefInfo {
                full_name: full.to_string(),
                name: name.clone(),
                kind: kind.to_string(),
                remote_name,
                target: commit.id().to_string(),
                short: repo::short_oid(&repo, commit.id()),
                upstream,
                ahead,
                behind,
                is_head: kind == "local" && !track.detached && track.branch == name,
                tag_kind: tag_kind.to_string(),
                subject: commit.summary().ok().flatten().unwrap_or("").to_string(),
                date: short_date(time.seconds(), time.offset_minutes()),
                time: time.seconds(),
            });
        }
    }

    out.sort_by(|a, b| {
        kind_rank(&a.kind)
            .cmp(&kind_rank(&b.kind))
            .then_with(|| match a.kind.as_str() {
                "local" => b.time.cmp(&a.time).then_with(|| a.name.cmp(&b.name)),
                _ => a.name.cmp(&b.name),
            })
    });

    Ok(RefSnapshot {
        head: track.branch,
        detached: track.detached,
        refs: out,
        remotes: remotes(&repo),
        stashes: stashes(&repo),
    })
}

fn resolve_commit<'repo>(repo: &'repo Repository, spec: &str) -> Result<git2::Commit<'repo>> {
    repo.revparse_single(spec)
        .and_then(|object| object.peel_to_commit())
        .map_err(fail)
}

fn status_letter(delta: Delta) -> &'static str {
    match delta {
        Delta::Added => "A",
        Delta::Deleted => "D",
        Delta::Renamed => "R",
        Delta::Copied => "C",
        _ => "M",
    }
}

/// `merge_base`（可为空）到 `head` 之间的文件改动与增删行数。
fn compare_files(root: &Path, repo: &Repository, base: Option<Oid>, head: Oid) -> Result<Vec<FileStat>> {
    let head_tree = repo.find_commit(head).and_then(|c| c.tree()).map_err(fail)?;
    let base_tree = match base {
        Some(id) => Some(repo.find_commit(id).and_then(|c| c.tree()).map_err(fail)?),
        None => None,
    };
    let mut opts = git2::DiffOptions::new();
    opts.ignore_submodules(true)
        .include_typechange(true)
        .show_binary(false);
    let mut diff = repo
        .diff_tree_to_tree(base_tree.as_ref(), Some(&head_tree), Some(&mut opts))
        .map_err(fail)?;
    let mut find = git2::DiffFindOptions::new();
    find.renames(true);
    let _ = diff.find_similar(Some(&mut find));

    let ws = repo::workspace(root)?;
    let mut out = Vec::new();
    for (index, delta) in diff.deltas().enumerate() {
        let raw = delta
            .new_file()
            .path()
            .or_else(|| delta.old_file().path())
            .map(|path| path.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let Some(path) = ws.to_vault(&raw) else {
            continue;
        };
        let binary = delta.flags().is_binary();
        let (add, del) = if binary {
            (0, 0)
        } else {
            match git2::Patch::from_diff(&diff, index) {
                Ok(Some(patch)) => patch
                    .line_stats()
                    .map(|(_, added, deleted)| (added as u32, deleted as u32))
                    .unwrap_or((0, 0)),
                _ => (0, 0),
            }
        };
        out.push(FileStat {
            path,
            status: status_letter(delta.status()).to_string(),
            add,
            del,
            binary,
        });
    }
    Ok(out)
}

/// `base` 与 `head` 的领先/落后、分叉点、`head` 独有提交与合并基之后的文件改动。
pub fn compare(root: &Path, base: &str, head: &str) -> Result<CompareResult> {
    let repo = repo::open(root)?;
    let base_commit = resolve_commit(&repo, base)?;
    let head_commit = resolve_commit(&repo, head)?;
    let (ahead, behind) = repo
        .graph_ahead_behind(head_commit.id(), base_commit.id())
        .unwrap_or((0, 0));
    let merge_base = repo.merge_base(base_commit.id(), head_commit.id()).ok();

    let labels = ref_map(&repo);
    let mut commits = Vec::new();
    let mut walk = repo.revwalk().map_err(fail)?;
    walk.push(head_commit.id()).map_err(fail)?;
    if let Some(base_id) = merge_base {
        walk.hide(base_id).map_err(fail)?;
    }
    let _ = walk.set_sorting(Sort::TIME);
    for oid in walk.flatten() {
        if let Ok(commit) = repo.find_commit(oid) {
            commits.push(commit_row(&repo, &commit, &labels));
        }
    }

    let files = compare_files(root, &repo, merge_base, head_commit.id())?;
    Ok(CompareResult {
        ahead: ahead as u32,
        behind: behind as u32,
        merge_base: merge_base.map(|id| id.to_string()),
        commits,
        files,
    })
}

/// 两个提交之间的单文件差异（比较视图里点开某个文件时用）。
pub fn compare_diff(root: &Path, base: &str, head: &str, file: &str) -> Result<crate::diff::Diff> {
    let ws = repo::workspace(root)?;
    let repo = &ws.repo;
    let base_commit = resolve_commit(repo, base)?;
    let head_commit = resolve_commit(repo, head)?;
    let merge_base = repo.merge_base(base_commit.id(), head_commit.id()).ok();
    let base_tree = match merge_base {
        Some(id) => Some(repo.find_commit(id).and_then(|c| c.tree()).map_err(fail)?),
        None => None,
    };
    let head_tree = head_commit.tree().map_err(fail)?;
    let mapped = ws.to_repo(file);
    let mut opts = git2::DiffOptions::new();
    opts.context_lines(3)
        .ignore_submodules(true)
        .include_typechange(true)
        .show_binary(false)
        .pathspec(&mapped);
    let diff = repo
        .diff_tree_to_tree(base_tree.as_ref(), Some(&head_tree), Some(&mut opts))
        .map_err(fail)?;
    let text = crate::fast::render_diff(diff)?;
    let mut parsed = crate::diff::parse(&text);
    crate::diff_text::localize(root, &mut parsed);
    Ok(parsed)
}
