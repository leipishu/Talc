//! 跨 IPC 的数据类型。字段形状就是前端拿到的形状（camelCase 由 serde 处理）。

use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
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

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Commit {
    pub hash: String,
    pub short: String,
    pub author: String,
    /// `%ad` with `--date=short`.
    pub date: String,
    /// Unix timestamp, used for grouping in the UI.
    #[ts(type = "number")]
    pub time: i64,
    pub subject: String,
    /// `%D`: branch and tag decorations, comma separated.
    pub refs: String,
    pub parents: Vec<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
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
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
#[ts(rename = "GitSnapshot")]
pub struct Snapshot {
    pub status: RepoStatus,
    pub log: Vec<Commit>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Branch {
    pub name: String,
    pub short: String,
    pub date: String,
    pub subject: String,
    pub current: bool,
    pub remote: bool,
    pub upstream: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct FileStat {
    pub path: String,
    /// `M` | `A` | `D` | `R` | `C`
    pub status: String,
    pub add: u32,
    pub del: u32,
    pub binary: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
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

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct MergeOutcome {
    /// `up-to-date` | `fast-forward` | `merged` | `conflict`
    pub kind: String,
    pub conflicts: Vec<String>,
    /// git's own summary text, shown when there is nothing more specific.
    pub message: String,
}
