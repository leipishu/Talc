//! Git integration.
//!
//! Reads (status, refs, graph, compare, diffs, commit detail) go through libgit2
//! in-process: spawning `git` costs 45–55 ms on Windows before it does any work,
//! and the panel asks for a snapshot after every save. Writes and network
//! operations still go through the system binary, which keeps credential helpers,
//! hooks, SSH agents, LFS and `insteadOf` working exactly as the user configured
//! them. See docs/adr/0003-git-strategy.md and docs/adr/0009-git-read-path.md.
//!
//! `git log` output and the commit graph only change when refs move, so they are
//! cached against a fingerprint of HEAD plus every ref — not the mtime of
//! `.git/HEAD`, which misses branch creation, fetches and tags.
//!
//! 模块划分（每个文件都在 400 行以内）：
//! * `model` 跨 IPC 数据类型；`outcome` 写操作结果与失败分类；
//! * `repo` 仓库发现、跟踪关系、操作状态、身份、引用指纹；
//! * `refs` 引用快照与比较；`graph` 提交图（lane 状态机 + 快照缓存）；
//! * `status` / `history` / `diff_text` / `diff` / `baseline` 读路径；
//! * `write` / `branch` / `remote` / `stash` / `tag` 写路径（系统 git）；
//! * `watch` `.git` 目录监听；`ignore` 忽略 `.talc/`。

mod fast;
mod ignore;

mod baseline;
mod branch;
mod diff;
mod diff_text;
mod exec;
mod graph;
mod history;
mod model;
mod outcome;
mod partial;
mod refs;
mod remote;
mod repo;
mod stash;
mod status;
mod submodule;
mod tag;
mod watch;
mod write;

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_graph;
#[cfg(test)]
mod tests_ops;

pub use baseline::file_baseline;
pub use branch::{
    checkout, cherry_pick, create_branch, delete_branch, merge, operation, rebase, rename_branch,
    resolve, revert, set_upstream,
};
pub use diff::Diff;
pub use diff_text::{diff, diff_parsed};
pub use graph::page as graph_page;
pub use history::{commit_detail, log, log_cached, snapshot};
pub use ignore::ensure_talc_ignored;
pub use model::{
    Change, Commit, CommitDetail, CommitGraphQuery, CompareResult, FileStat, GitOutcome, GraphPage,
    Identity, OperationState, RefInfo, RefLabel, RefSnapshot, RemoteInfo, RepoInfo, RepoStatus,
    Snapshot, StashInfo, SubmoduleInfo,
};
pub use partial::stage_hunk;
pub use refs::{compare, compare_diff, refs};
pub use remote::{fetch, pull, push, remote_add, remote_remove, sync};
pub use repo::{git_dir, identity, refs_fingerprint, repo_info, set_identity};
pub use stash::{stash_apply, stash_diff, stash_drop, stash_push};
pub use status::status;
pub use submodule::{sync as submodule_sync, update as submodule_update};
pub use tag::{tag_create, tag_delete, tag_push};
pub use watch::{start_git_watch, GitWatch};
pub use write::{commit, discard, reset, stage, undo_last_commit, unstage};
