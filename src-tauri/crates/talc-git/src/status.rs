//! 工作区状态：先 libgit2，失败回落到 porcelain 解析。

use std::path::Path;

use talc_core::Result;

use crate::exec::{parse_tracking, run_z, unquote_path};
use crate::fast;
use crate::model::{Change, RepoStatus};

pub fn status(root: &Path) -> Result<RepoStatus> {
    // 库根本身必须是仓库根：先卡一道，避免 CLI 回落时 git 自己往父目录找到别的仓库。
    let _repo = crate::repo::open(root)?;
    fast::status(root).or_else(|_| status_cli(root))
}

/// Porcelain-parsing status, kept as the fallback path.
pub(super) fn status_cli(root: &Path) -> Result<RepoStatus> {
    let ws = crate::repo::workspace(root)?;
    let mut args = vec!["status", "--porcelain=v1", "-b", "-z"];
    if !ws.prefix.is_empty() {
        args.push("-uall");
    }
    let parts = run_z(root, &args)?;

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
        let repo_path = unquote_path(&entry[3..]);

        // Renames and copies carry the original path as the next record.
        let renamed = code.starts_with('R') || code.starts_with('C');
        let origin = if renamed && index < parts.len() {
            let original = unquote_path(&parts[index]);
            index += 1;
            Some(original)
        } else {
            None
        };
        let Some(path) = ws.to_vault(&repo_path).filter(|path| !path.is_empty()) else {
            continue;
        };
        let origin = origin.and_then(|old| ws.to_vault(&old));

        let column = |value: Option<char>| match value {
            Some(' ') | None => String::new(),
            Some(other) => other.to_string(),
        };
        let conflicted = code == "UU"
            || code == "AA"
            || code == "DD"
            || code == "AU"
            || code == "UA"
            || code == "DU"
            || code == "UD";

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
    let operation = crate::repo::operation(&ws.repo);
    let merging = operation
        .as_ref()
        .is_some_and(|state| state.kind == "merge");
    let detached = branch == "HEAD";

    Ok(RepoStatus {
        branch,
        ahead,
        behind,
        changes,
        upstream,
        merging,
        conflicted,
        detached,
        operation,
        submodules: crate::submodule::list(&ws),
    })
}
