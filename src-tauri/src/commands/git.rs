//! Git 命令：只做路径规范化与转发，业务逻辑全在 `talc-git`。
//!
//! 读命令与写命令都切到阻塞线程池（`spawn_blocking`）：Tauri 的同步命令跑在主线程，
//! 一次网络操作就会把窗口卡住。写命令统一返回 `GitOutcome`——冲突、前置条件不满足、
//! git 执行失败都是正常返回值，只有基础设施错误（找不到 git、路径非法）才走 `AppError`。

use talc_core::{codes, normalize, AppError, Result};
use talc_git::{
    Commit, CommitDetail, CommitGraphQuery, CompareResult, Diff, GitOutcome, GraphPage, Identity,
    RefSnapshot, RepoInfo, RepoStatus, Snapshot,
};
use tauri::{AppHandle, State};

use crate::git_host::GitHost;

async fn blocking<T, F>(work: F) -> Result<T>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|err| AppError::new(codes::GIT_FAILED, err.to_string()))?
}

// ── queries ───────────────────────────────────────────────────────────────

#[tauri::command]
pub fn git_ignore_talc(root: String) -> Result<bool> {
    let target = normalize(&root)?;
    talc_git::ensure_talc_ignored(&target)
}

#[tauri::command]
pub async fn git_repo_info(path: String) -> Result<RepoInfo> {
    let target = normalize(&path)?;
    blocking(move || talc_git::repo_info(&target)).await
}

#[tauri::command]
pub async fn git_status(path: String) -> Result<RepoStatus> {
    let target = normalize(&path)?;
    blocking(move || talc_git::status(&target)).await
}

/// 面板首屏：状态与历史一次拿回（启动台仍在用）。
#[tauri::command]
pub async fn git_snapshot(path: String, limit: Option<usize>) -> Result<Snapshot> {
    let target = normalize(&path)?;
    let limit = limit.unwrap_or(60);
    blocking(move || talc_git::snapshot(&target, limit)).await
}

#[tauri::command]
pub async fn git_log(
    path: String,
    limit: Option<usize>,
    skip: Option<usize>,
) -> Result<Vec<Commit>> {
    let target = normalize(&path)?;
    let limit = limit.unwrap_or(60);
    let skip = skip.unwrap_or(0);
    blocking(move || talc_git::log_cached(&target, limit, skip)).await
}

#[tauri::command]
pub async fn git_refs(path: String) -> Result<RefSnapshot> {
    let target = normalize(&path)?;
    blocking(move || talc_git::refs(&target)).await
}

#[tauri::command]
pub async fn git_graph(path: String, query: CommitGraphQuery) -> Result<GraphPage> {
    let target = normalize(&path)?;
    blocking(move || talc_git::graph_page(&target, &query)).await
}

#[tauri::command]
pub async fn git_compare(path: String, base: String, head: String) -> Result<CompareResult> {
    let target = normalize(&path)?;
    blocking(move || talc_git::compare(&target, &base, &head)).await
}

#[tauri::command]
pub async fn git_compare_diff(
    path: String,
    base: String,
    head: String,
    file: String,
) -> Result<Diff> {
    let target = normalize(&path)?;
    blocking(move || talc_git::compare_diff(&target, &base, &head, &file)).await
}

/// 结构化 diff：行号、hunk 边界、文件状态都在 Rust 侧算好。
#[tauri::command]
pub async fn git_diff_structured(
    path: String,
    file: Option<String>,
    staged: Option<bool>,
    commit: Option<String>,
) -> Result<Diff> {
    let target = normalize(&path)?;
    let staged = staged.unwrap_or(false);
    blocking(move || talc_git::diff_parsed(&target, file.as_deref(), staged, commit.as_deref()))
        .await
}

/// 源码模式行标的基线：index 里这一篇的文本，`None` 表示没有基线
/// （未跟踪 / 不在仓库 / 二进制）。
#[tauri::command]
pub async fn git_file_baseline(root: String, file: String) -> Result<Option<String>> {
    let target = normalize(&root)?;
    blocking(move || talc_git::file_baseline(&target, &file)).await
}

#[tauri::command]
pub async fn git_commit_detail(path: String, hash: String) -> Result<CommitDetail> {
    let target = normalize(&path)?;
    blocking(move || talc_git::commit_detail(&target, &hash)).await
}

#[tauri::command]
pub async fn git_stash_diff(path: String, index: u32) -> Result<Diff> {
    let target = normalize(&path)?;
    blocking(move || talc_git::stash_diff(&target, index)).await
}

#[tauri::command]
pub async fn git_identity(path: String) -> Result<Option<Identity>> {
    let target = normalize(&path)?;
    blocking(move || talc_git::identity(&target)).await
}

/// 开始监听 `path` 所在仓库的 git 目录；变化通过 `git://changed` 事件广播。
#[tauri::command]
pub async fn git_watch(app: AppHandle, host: State<'_, GitHost>, path: String) -> Result<bool> {
    let target = normalize(&path)?;
    let host = host.inner().clone();
    blocking(move || host.watch(&app, &target)).await
}

// ── staging & commits ─────────────────────────────────────────────────────

#[tauri::command]
pub async fn git_stage(path: String, files: Vec<String>) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::stage(&target, &files)).await
}

#[tauri::command]
pub async fn git_unstage(path: String, files: Vec<String>) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::unstage(&target, &files)).await
}

#[tauri::command]
pub async fn git_stage_hunk(
    path: String,
    file: String,
    hunk: u32,
    staged: Option<bool>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let staged = staged.unwrap_or(false);
    blocking(move || talc_git::stage_hunk(&target, &file, hunk as usize, staged)).await
}

#[tauri::command]
pub async fn git_discard(path: String, files: Vec<String>) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::discard(&target, &target, &files)).await
}

#[tauri::command]
pub async fn git_commit(
    path: String,
    message: String,
    amend: Option<bool>,
    stage_all: Option<bool>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let amend = amend.unwrap_or(false);
    let stage_all = stage_all.unwrap_or(false);
    blocking(move || talc_git::commit(&target, &message, amend, stage_all)).await
}

#[tauri::command]
pub async fn git_undo_last_commit(path: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::undo_last_commit(&target)).await
}

#[tauri::command]
pub async fn git_reset(path: String, reference: String, mode: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::reset(&target, &reference, &mode)).await
}

// ── branches & history operations ─────────────────────────────────────────

#[tauri::command]
pub async fn git_checkout(
    path: String,
    reference: String,
    allow_stash: Option<bool>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let allow_stash = allow_stash.unwrap_or(false);
    blocking(move || talc_git::checkout(&target, &reference, allow_stash)).await
}

#[tauri::command]
pub async fn git_create_branch(
    path: String,
    name: String,
    start_point: Option<String>,
    checkout: Option<bool>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let checkout = checkout.unwrap_or(true);
    blocking(move || talc_git::create_branch(&target, &name, start_point.as_deref(), checkout))
        .await
}

#[tauri::command]
pub async fn git_rename_branch(path: String, old: String, new: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::rename_branch(&target, &old, &new)).await
}

#[tauri::command]
pub async fn git_delete_branch(
    path: String,
    name: String,
    remote: Option<bool>,
    force: Option<bool>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let remote = remote.unwrap_or(false);
    let force = force.unwrap_or(false);
    blocking(move || talc_git::delete_branch(&target, &name, remote, force)).await
}

#[tauri::command]
pub async fn git_set_upstream(
    path: String,
    name: String,
    upstream: Option<String>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::set_upstream(&target, &name, upstream.as_deref())).await
}

#[tauri::command]
pub async fn git_merge(path: String, reference: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::merge(&target, &reference)).await
}

#[tauri::command]
pub async fn git_rebase(path: String, onto: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::rebase(&target, &onto)).await
}

#[tauri::command]
pub async fn git_cherry_pick(path: String, hash: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::cherry_pick(&target, &hash)).await
}

#[tauri::command]
pub async fn git_revert(path: String, hash: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::revert(&target, &hash)).await
}

#[tauri::command]
pub async fn git_operation(path: String, action: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::operation(&target, &action)).await
}

#[tauri::command]
pub async fn git_resolve(path: String, file: String, side: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::resolve(&target, &file, &side)).await
}

// ── remotes, stashes, tags, identity ──────────────────────────────────────

#[tauri::command]
pub async fn git_push(path: String, force: Option<bool>) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let force = force.unwrap_or(false);
    blocking(move || talc_git::push(&target, force)).await
}

#[tauri::command]
pub async fn git_pull(path: String, strategy: Option<String>) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::pull(&target, strategy.as_deref())).await
}

#[tauri::command]
pub async fn git_sync(path: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::sync(&target)).await
}

#[tauri::command]
pub async fn git_fetch(
    path: String,
    remote: Option<String>,
    prune: Option<bool>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let prune = prune.unwrap_or(false);
    blocking(move || talc_git::fetch(&target, remote.as_deref(), prune)).await
}

#[tauri::command]
pub async fn git_remote_add(path: String, name: String, url: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::remote_add(&target, &name, &url)).await
}

#[tauri::command]
pub async fn git_remote_remove(path: String, name: String) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::remote_remove(&target, &name)).await
}

#[tauri::command]
pub async fn git_stash_push(
    path: String,
    message: Option<String>,
    include_untracked: Option<bool>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let include_untracked = include_untracked.unwrap_or(false);
    blocking(move || talc_git::stash_push(&target, message.as_deref(), include_untracked)).await
}

#[tauri::command]
pub async fn git_stash_apply(path: String, index: u32, pop: Option<bool>) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    let pop = pop.unwrap_or(false);
    blocking(move || talc_git::stash_apply(&target, index, pop)).await
}

#[tauri::command]
pub async fn git_stash_drop(path: String, index: u32) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::stash_drop(&target, index)).await
}

#[tauri::command]
pub async fn git_tag_create(
    path: String,
    name: String,
    target: Option<String>,
    message: Option<String>,
) -> Result<GitOutcome> {
    let dir = normalize(&path)?;
    blocking(move || talc_git::tag_create(&dir, &name, target.as_deref(), message.as_deref())).await
}

#[tauri::command]
pub async fn git_tag_delete(
    path: String,
    name: String,
    remote: Option<String>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::tag_delete(&target, &name, remote.as_deref())).await
}

#[tauri::command]
pub async fn git_tag_push(
    path: String,
    name: String,
    remote: Option<String>,
) -> Result<GitOutcome> {
    let target = normalize(&path)?;
    blocking(move || talc_git::tag_push(&target, &name, remote.as_deref())).await
}

#[tauri::command]
pub async fn git_identity_set(
    path: String,
    name: String,
    email: String,
    global: bool,
) -> Result<()> {
    let target = normalize(&path)?;
    blocking(move || talc_git::set_identity(&target, &name, &email, global)).await
}
