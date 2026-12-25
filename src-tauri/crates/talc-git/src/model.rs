//! 跨 IPC 的数据类型。字段形状就是前端拿到的形状（camelCase 由 serde 处理）。
//!
//! 命名约定：分支 / 远程 / 标签一律用**引用全名**（`refs/heads/x`）或带前缀的短名
//! （`origin/x`）区分身份，提交短哈希只放在 `short` / `target` 字段里，绝不与名称混用。

use serde::{Deserialize, Serialize};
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

/// 提交上挂着的引用徽章。`kind`：`head` | `local` | `remote` | `tag`。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RefLabel {
    pub name: String,
    pub kind: String,
    pub is_head: bool,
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
    /// Structured version of `refs`, used for badges in the graph and history.
    pub labels: Vec<RefLabel>,
}

/// 进行中的仓库操作（merge / rebase / cherry-pick / revert）。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct OperationState {
    /// `merge` | `rebase` | `cherry-pick` | `revert`
    pub kind: String,
    pub step: Option<u32>,
    pub total: Option<u32>,
    /// Short oid of HEAD while the operation is paused, if any.
    pub head: Option<String>,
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
    /// HEAD is not on a branch.
    pub detached: bool,
    pub operation: Option<OperationState>,
    /// 仓库声明的子模块（含未初始化 / 工作区有改动 / 提交与记录不一致）。
    pub submodules: Vec<SubmoduleInfo>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SubmoduleInfo {
    /// 库相对路径，`/` 分隔。
    pub path: String,
    pub name: String,
    pub url: String,
    /// `.gitmodules` 里配置的分支；未配置为空串。
    pub branch: String,
    /// 子模块当前检出的提交短哈希；未初始化为空串。
    pub head: String,
    /// 父仓库记录（HEAD / index）的提交短哈希。
    pub recorded: String,
    pub initialized: bool,
    /// 子模块工作区有未提交改动或未跟踪文件。
    pub dirty: bool,
    /// 当前检出的提交与父仓库记录的不一致（有新提交或落后）。
    pub out_of_sync: bool,
    pub ahead: u32,
    pub behind: u32,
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
pub struct Identity {
    pub name: String,
    pub email: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RepoInfo {
    /// Vault root the panel was opened for.
    pub root: String,
    /// Repository work tree root; may be a parent of `root`.
    pub toplevel: String,
    pub git_dir: String,
    pub branch: String,
    pub upstream: String,
    pub ahead: u32,
    pub behind: u32,
    pub detached: bool,
    /// False on a fresh repository before the first commit.
    pub has_head: bool,
    pub operation: Option<OperationState>,
    pub identity: Option<Identity>,
}

/// 一条引用。`kind`：`local` | `remote` | `tag`。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RefInfo {
    /// Full ref name, e.g. `refs/heads/main`, `refs/remotes/origin/main`, `refs/tags/v1`.
    pub full_name: String,
    /// Short name as git prints it: `main`, `origin/main`, `v1`.
    pub name: String,
    pub kind: String,
    /// Remote name for `kind == "remote"`, empty otherwise.
    pub remote_name: String,
    /// Commit oid the ref points at.
    pub target: String,
    /// Short oid of `target`.
    pub short: String,
    /// Upstream short name for local branches, empty otherwise.
    pub upstream: String,
    pub ahead: u32,
    pub behind: u32,
    pub is_head: bool,
    /// `annotated` | `lightweight` for tags, empty otherwise.
    pub tag_kind: String,
    pub subject: String,
    pub date: String,
    #[ts(type = "number")]
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RemoteInfo {
    pub name: String,
    pub url: String,
    pub push_url: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct StashInfo {
    pub index: u32,
    pub message: String,
    pub date: String,
    #[ts(type = "number")]
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RefSnapshot {
    pub head: String,
    pub detached: bool,
    pub refs: Vec<RefInfo>,
    pub remotes: Vec<RemoteInfo>,
    pub stashes: Vec<StashInfo>,
}

/// 提交图查询。`scope`：`all` | `head` | `branch` | `tag` | `range`。
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CommitGraphQuery {
    pub scope: String,
    pub name: Option<String>,
    pub base: Option<String>,
    pub offset: u32,
    pub limit: u32,
}

/// 贯穿本行的一条泳道：`from` 是进入本行的列，`to` 是离开本行的列。
/// 两者不同表示该列在本行向左收拢（前面的列被移除）。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct LaneSpan {
    pub from: u16,
    pub to: u16,
    pub color: u8,
}

/// 同一提交被多列等待时，其余列从上方弯入节点所在列。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct LaneJoin {
    pub lane: u16,
    pub color: u8,
}

/// 从本行节点连向除首父之外某个父提交所在列的连线。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct LaneEdge {
    pub to: u16,
    pub color: u8,
}

/// 提交图的一行：节点所在列、贯穿本行的泳道、汇入节点的列、连向合并父提交的连线。
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GraphRow {
    pub commit: Commit,
    pub lane: u16,
    pub color: u8,
    /// 节点上方是否有来自上一行的竖线。
    pub from_above: bool,
    pub through: Vec<LaneSpan>,
    pub joins: Vec<LaneJoin>,
    pub edges: Vec<LaneEdge>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GraphPage {
    pub rows: Vec<GraphRow>,
    pub next_offset: Option<u32>,
    /// 已经走完历史（或被行数上限截断），不会再有下一页。
    pub complete: bool,
    /// 命中行数上限：界面提示用户按分支筛选。
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CompareResult {
    pub ahead: u32,
    pub behind: u32,
    pub merge_base: Option<String>,
    pub commits: Vec<Commit>,
    pub files: Vec<FileStat>,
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

/// 写操作的结果。`kind`：`done` | `conflict` | `blocked` | `failed`。
///
/// * `done`：操作完成，`message` 为 git 的摘要，`changed` 为受影响的工作区路径；
/// * `conflict`：操作留下冲突，`conflicts` 为冲突文件，`operation` 为当前操作状态；
/// * `blocked`：前置条件不满足、需要用户决定，`code` 是稳定错误码，`files` 是相关文件；
/// * `failed`：git 执行失败，`code` 为分类后的稳定错误码，`output` 是 git 原始输出尾部。
#[derive(Debug, Clone, Default, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GitOutcome {
    pub kind: String,
    pub message: String,
    pub changed: Vec<String>,
    pub conflicts: Vec<String>,
    pub code: String,
    pub hint: String,
    /// `failed` 时的 git 原始输出尾部。
    pub output: String,
    /// `blocked` 时相关的工作区文件。
    pub files: Vec<String>,
    pub operation: Option<OperationState>,
}
