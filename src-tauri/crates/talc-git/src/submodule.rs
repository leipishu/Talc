//! 子模块：状态盘点与更新 / 同步地址。
//!
//! 读状态走 libgit2（与 status 同一次扫描口径）；更新与同步地址走系统 git，
//! 因为递归拉取需要凭据助手、SSH agent 与用户配置的 `insteadOf`。

use std::path::Path;

use git2::{Oid, SubmoduleIgnore, SubmoduleStatus};
use talc_core::Result;

use crate::exec::{exclusive, rev_parse, spawn, valid_path};
use crate::model::{GitOutcome, SubmoduleInfo};
use crate::outcome::{combined, finish};
use crate::repo::Workspace;

fn short(id: Option<Oid>) -> String {
    id.map(|value| {
        let text = value.to_string();
        text[..text.len().min(7)].to_string()
    })
    .unwrap_or_default()
}

/// 仓库里所有落在库根范围内的子模块。按路径排序，界面直接遍历。
pub(crate) fn list(ws: &Workspace) -> Vec<SubmoduleInfo> {
    let repo = &ws.repo;
    let Ok(mut subs) = repo.submodules() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for sub in subs.iter_mut() {
        let name = sub.name().unwrap_or("").to_string();
        let raw_path = sub.path().to_string_lossy().replace('\\', "/");
        let Some(path) = ws.to_vault(&raw_path).filter(|path| !path.is_empty()) else {
            continue;
        };
        let url = sub.url().ok().flatten().unwrap_or("").to_string();
        let branch = sub.branch().ok().flatten().unwrap_or("").to_string();
        let recorded_id = sub.head_id().or_else(|| sub.index_id());
        let workdir_id = sub.workdir_id();
        let status = repo
            .submodule_status(&name, SubmoduleIgnore::None)
            .unwrap_or_else(|_| SubmoduleStatus::empty());
        let initialized = !status.is_wd_uninitialized() && workdir_id.is_some();
        let dirty = initialized
            && status.intersects(
                SubmoduleStatus::WD_WD_MODIFIED
                    | SubmoduleStatus::WD_INDEX_MODIFIED
                    | SubmoduleStatus::WD_UNTRACKED
                    | SubmoduleStatus::WD_ADDED
                    | SubmoduleStatus::WD_DELETED,
            );
        let out_of_sync = initialized
            && (matches!((recorded_id, workdir_id), (Some(a), Some(b)) if a != b)
                || status.is_wd_modified());
        let (ahead, behind) = match sub.open() {
            Ok(child) => {
                let track = crate::repo::tracking(&child);
                (track.ahead, track.behind)
            }
            Err(_) => (0, 0),
        };
        out.push(SubmoduleInfo {
            path,
            name,
            url,
            branch,
            head: short(workdir_id),
            recorded: short(recorded_id),
            initialized,
            dirty,
            out_of_sync,
            ahead,
            behind,
        });
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out
}

/// `git submodule update --init --recursive`：把子模块检出到父仓库记录的提交。
/// 指定 `path` 时只更新那一个子模块。
pub fn update(root: &Path, path: Option<&str>) -> Result<GitOutcome> {
    let _guard = exclusive();
    let ws = crate::repo::workspace(root)?;
    let before = rev_parse(root, "HEAD");
    let mut args: Vec<&str> = vec!["submodule", "update", "--init", "--recursive"];
    let mapped = match path.map(str::trim).filter(|value| !value.is_empty()) {
        Some(target) => {
            valid_path(target)?;
            Some(ws.to_repo(target))
        }
        None => None,
    };
    if let Some(target) = mapped.as_deref() {
        args.push("--");
        args.push(target);
    }
    let output = spawn(root, &args)?;
    Ok(finish(root, before.as_deref(), &output, &combined(&output)))
}

/// `git submodule sync --recursive`：把 `.gitmodules` 里的地址写回本地配置。
pub fn sync(root: &Path) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    let output = spawn(root, &["submodule", "sync", "--recursive"])?;
    Ok(finish(root, before.as_deref(), &output, &combined(&output)))
}
