//! 提交图查询：按范围收集 tips、拓扑遍历、增量算 lane，并按引用指纹缓存。

mod cache;
mod lanes;

pub(crate) use lanes::Lanes;

use std::collections::HashSet;
use std::path::Path;

use git2::{Oid, Repository, Sort};
use talc_core::{codes, AppError, Result};

use crate::fast::{commit_row, ref_map};
use crate::model::{CommitGraphQuery, GraphRow, LaneEdge, LaneJoin, LaneSpan};
use crate::repo;

/// 单次会话里最多展开的提交数；超过就让用户按分支筛选。
pub(super) const MAX_ROWS: usize = 5000;
pub(super) const MAX_LIMIT: u32 = 200;

fn fail(err: git2::Error) -> AppError {
    AppError::new(codes::GIT_FAILED, err.message().to_string())
}

pub(super) fn scope_key(query: &CommitGraphQuery) -> String {
    match query.scope.as_str() {
        "branch" | "tag" | "head" => {
            format!("{}:{}", query.scope, query.name.clone().unwrap_or_default())
        }
        "range" => format!(
            "range:{}..{}",
            query.base.clone().unwrap_or_default(),
            query.name.clone().unwrap_or_default()
        ),
        other => other.to_string(),
    }
}

fn resolve_oid(repo: &Repository, spec: &str) -> Option<Oid> {
    repo.revparse_single(spec)
        .ok()
        .and_then(|object| object.peel_to_commit().ok())
        .map(|commit| commit.id())
}

/// 短名按「本地分支 → 远程分支 → 标签 → 任意 revspec」依次尝试。
fn resolve_ref(repo: &Repository, name: &str) -> Option<Oid> {
    let candidates = [
        format!("refs/heads/{name}"),
        format!("refs/remotes/{name}"),
        format!("refs/tags/{name}"),
        name.to_string(),
    ];
    candidates
        .iter()
        .find_map(|candidate| resolve_oid(repo, candidate))
}

fn all_tips(repo: &Repository) -> Vec<Oid> {
    let mut out: Vec<Oid> = Vec::new();
    let mut seen: HashSet<Oid> = HashSet::new();
    if let Ok(references) = repo.references() {
        for reference in references.flatten() {
            let Ok(full) = reference.name() else { continue };
            let include = full.starts_with("refs/heads/")
                || full.starts_with("refs/tags/")
                || (full.starts_with("refs/remotes/") && !full.ends_with("/HEAD"));
            if !include {
                continue;
            }
            let Some(commit) = reference.peel_to_commit().ok() else {
                continue;
            };
            if seen.insert(commit.id()) {
                out.push(commit.id());
            }
        }
    }
    out
}

/// 按查询范围把起点推进 revwalk。返回是否真的推入了任何起点。
fn seed(repo: &Repository, walk: &mut git2::Revwalk<'_>, query: &CommitGraphQuery) -> Result<bool> {
    let name = query.name.clone().unwrap_or_default();
    match query.scope.as_str() {
        "head" => {
            let head = repo.head().ok().and_then(|head| head.peel_to_commit().ok());
            Ok(match head {
                Some(commit) => {
                    walk.push(commit.id()).map_err(fail)?;
                    true
                }
                None => false,
            })
        }
        "branch" | "tag" => match resolve_ref(repo, &name) {
            Some(oid) => {
                walk.push(oid).map_err(fail)?;
                Ok(true)
            }
            None => Err(AppError::new(
                codes::GIT_FAILED,
                format!("unknown ref: {name}"),
            )),
        },
        "range" => {
            let head = resolve_ref(repo, &name)
                .ok_or_else(|| AppError::new(codes::GIT_FAILED, format!("unknown ref: {name}")))?;
            let base_spec = query.base.clone().unwrap_or_else(|| "HEAD~1".to_string());
            let base = resolve_ref(repo, &base_spec).ok_or_else(|| {
                AppError::new(codes::GIT_FAILED, format!("unknown ref: {base_spec}"))
            })?;
            walk.push(head).map_err(fail)?;
            walk.hide(base).map_err(fail)?;
            Ok(true)
        }
        _ => {
            let tips = all_tips(repo);
            for oid in &tips {
                let _ = walk.push(*oid);
            }
            Ok(!tips.is_empty())
        }
    }
}

/// 计算到 `want` 行为止的图。返回 `(rows, exhausted, truncated)`。
pub(super) fn compute(
    root: &Path,
    query: &CommitGraphQuery,
    want: usize,
) -> Result<(Vec<GraphRow>, bool, bool)> {
    let repo = repo::open(root)?;
    let labels = ref_map(&repo);
    let mut walk = repo.revwalk().map_err(fail)?;
    walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)
        .map_err(fail)?;
    if !seed(&repo, &mut walk, query)? {
        return Ok((Vec::new(), true, false));
    }

    let mut lanes = Lanes::new();
    let mut rows: Vec<GraphRow> = Vec::with_capacity(want.min(256));
    let mut exhausted = true;
    for oid in walk {
        if rows.len() >= want {
            exhausted = false;
            break;
        }
        let Ok(oid) = oid else { continue };
        let Ok(commit) = repo.find_commit(oid) else {
            continue;
        };
        let parents: Vec<String> = commit.parent_ids().map(|id| id.to_string()).collect();
        let step = lanes.step(&oid.to_string(), &parents);
        rows.push(GraphRow {
            commit: commit_row(&repo, &commit, &labels),
            lane: step.lane,
            color: step.color,
            from_above: step.from_above,
            through: step
                .through
                .iter()
                .map(|(from, to, color)| LaneSpan {
                    from: *from,
                    to: *to,
                    color: *color,
                })
                .collect(),
            joins: step
                .joins
                .iter()
                .map(|(lane, color)| LaneJoin {
                    lane: *lane,
                    color: *color,
                })
                .collect(),
            edges: step
                .edges
                .iter()
                .map(|(to, color)| LaneEdge {
                    to: *to,
                    color: *color,
                })
                .collect(),
        });
    }
    let truncated = !exhausted && want >= MAX_ROWS && rows.len() >= MAX_ROWS;
    Ok((rows, exhausted, truncated))
}

pub fn page(root: &Path, query: &CommitGraphQuery) -> Result<crate::model::GraphPage> {
    cache::page(root, query)
}
