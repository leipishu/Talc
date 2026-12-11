//! Git integration.
//!
//! Reads (status, history, diffs, commit detail) go through libgit2 in-process:
//! spawning `git` costs 45–55 ms on Windows before it does any work, and the
//! panel asks for a snapshot after every save. Writes and network operations
//! still go through the system binary, which keeps credential helpers, hooks,
//! SSH agents, LFS and `insteadOf` working exactly as the user configured them.
//! See docs/adr/0003-git-strategy.md and docs/adr/0009-git-read-path.md.
//!
//! `git log` output only changes when HEAD moves, so it is cached against the
//! mtime of `.git/HEAD` — opening the history tab a second time does no work.
//!
//! 文件按职责拆开：`model` 数据类型、`exec` 进程封装、`status` / `history` /
//! `branch` / `write` 四组命令、`diff_text` 文本 diff 与提交详情、`baseline`
//! 编辑器行标要的那份 index 文本。
//! 读路径一律「先 libgit2，失败再回落到 porcelain 解析」。

pub mod diff;
mod fast;
mod ignore;

mod baseline;
mod branch;
mod diff_text;
mod exec;
mod history;
mod model;
mod status;
mod write;

#[cfg(test)]
mod tests;

pub use baseline::file_baseline;
pub use branch::{branches, checkout, create_branch, fetch, merge, merge_abort, resolve};
pub use diff::Diff;
pub use diff_text::{diff, diff_parsed};
pub use history::{commit_detail, log, log_cached, snapshot};
pub use ignore::ensure_talc_ignored;
pub use model::{
    Branch, Change, Commit, CommitDetail, FileStat, MergeOutcome, RepoStatus, Snapshot,
};
pub use status::status;
pub use write::{commit, discard, push, stage, unstage};
