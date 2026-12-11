//! Git 命令：状态、历史、分支、暂存、提交、推送。

use talc_core::{normalize, Result};
use talc_git::RepoStatus;

/// 打开工作区时顺手把 `<根>/.talc/` 补进所在仓库的本地忽略列表（`.git/info/exclude`），
/// 不动被版本库跟踪的 `.gitignore`。返回是否真的写了；不在仓库里或已经被忽略都是 `false`。
#[tauri::command]
pub fn git_ignore_talc(root: String) -> Result<bool> {
    let target = normalize(&root)?;
    talc_git::ensure_talc_ignored(&target)
}

#[tauri::command]
pub fn git_status(path: String) -> Result<RepoStatus> {
    let target = normalize(&path)?;
    talc_git::status(&target)
}

/// 面板首屏：状态与历史一次拿回，两个 git 进程并行。
#[tauri::command]
pub fn git_snapshot(path: String, limit: Option<usize>) -> Result<talc_git::Snapshot> {
    let target = normalize(&path)?;
    talc_git::snapshot(&target, limit.unwrap_or(60))
}

#[tauri::command]
pub fn git_log(
    path: String,
    limit: Option<usize>,
    skip: Option<usize>,
) -> Result<Vec<talc_git::Commit>> {
    let target = normalize(&path)?;
    talc_git::log_cached(&target, limit.unwrap_or(60), skip.unwrap_or(0))
}

/// 结构化 diff：行号、hunk 边界、文件状态都在 Rust 侧算好。
#[tauri::command]
pub fn git_diff_structured(
    path: String,
    file: Option<String>,
    staged: Option<bool>,
    commit: Option<String>,
) -> Result<talc_git::Diff> {
    let target = normalize(&path)?;
    talc_git::diff_parsed(
        &target,
        file.as_deref(),
        staged.unwrap_or(false),
        commit.as_deref(),
    )
}

/// 源码模式行标的基线：index 里这一篇的文本，`None` 表示没有基线
/// （未跟踪 / 不在仓库 / 二进制）。行标由前端按这份文本实时算，
/// 保存一次就重新取一次会让色条晚好几秒才出现。
#[tauri::command]
pub fn git_file_baseline(root: String, file: String) -> Result<Option<String>> {
    let target = normalize(&root)?;
    talc_git::file_baseline(&target, &file)
}

#[tauri::command]
pub fn git_commit_detail(path: String, hash: String) -> Result<talc_git::CommitDetail> {
    let target = normalize(&path)?;
    talc_git::commit_detail(&target, &hash)
}
#[tauri::command]
pub fn git_branches(path: String) -> Result<Vec<talc_git::Branch>> {
    let target = normalize(&path)?;
    talc_git::branches(&target)
}

#[tauri::command]
pub fn git_checkout(path: String, reference: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::checkout(&target, &reference)
}

#[tauri::command]
pub fn git_create_branch(path: String, name: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::create_branch(&target, &name)
}

#[tauri::command]
pub fn git_fetch(path: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::fetch(&target)
}

#[tauri::command]
pub fn git_merge(path: String, reference: String) -> Result<talc_git::MergeOutcome> {
    let target = normalize(&path)?;
    talc_git::merge(&target, &reference)
}

#[tauri::command]
pub fn git_merge_abort(path: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::merge_abort(&target)
}

#[tauri::command]
pub fn git_resolve(path: String, file: String, side: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::resolve(&target, &file, &side)
}

#[tauri::command]
pub fn git_stage(path: String, files: Vec<String>) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::stage(&target, &files)
}

#[tauri::command]
pub fn git_unstage(path: String, files: Vec<String>) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::unstage(&target, &files)
}

#[tauri::command]
pub fn git_discard(path: String, files: Vec<String>) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::discard(&target, &files)
}

#[tauri::command]
pub fn git_commit(path: String, message: String, files: Option<Vec<String>>) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::commit(&target, &message, files.as_deref().unwrap_or(&[]))
}

#[tauri::command]
pub fn git_push(path: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_git::push(&target)
}
