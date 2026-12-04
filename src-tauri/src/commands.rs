//! Thin IPC surface. Everything here validates input, delegates to a crate and
//! returns a structured error; no business logic lives in this file.

use talc_core::{normalize, AppError, Result};
use talc_git::RepoStatus;
use talc_site::{Article, Issue, SiteProfile};
use talc_vault::{Backlink, Hit, Node, Stamp, TrashEntry};

#[tauri::command]
pub fn read_document(path: String) -> Result<String> {
    let target = normalize(&path)?;
    talc_vault::read_text(&target)
}

#[tauri::command]
pub fn write_document(path: String, content: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_vault::write_text(&target, &content)
}

/// 文件指纹，前端拿它判断「磁盘上的文件是不是被别人改了」。
#[tauri::command]
pub fn file_stamp(path: String) -> Result<Stamp> {
    let target = normalize(&path)?;
    talc_vault::stamp(&target)
}

#[tauri::command]
pub fn create_note(path: String, content: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_vault::create_note(&target, &content)
}

#[tauri::command]
pub fn create_dir(path: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_vault::create_dir(&target)
}

/// 在系统文件管理器里定位这个文件（Windows 是选中，macOS 是 Finder 里指出来）。
#[tauri::command]
pub fn reveal_path(path: String) -> Result<()> {
    let target = normalize(&path)?;
    if !target.exists() {
        return Err(AppError::new(
            "file.not_found",
            target.display().to_string(),
        ));
    }
    reveal(&target)
}

#[cfg(target_os = "windows")]
fn reveal(target: &std::path::Path) -> Result<()> {
    // explorer 即使成功也会返回非 0，所以只 spawn、不等退出码。
    std::process::Command::new("explorer")
        .arg(format!("/select,{}", target.display()))
        .spawn()
        .map_err(|err| AppError::io("file.unwritable", &err))?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn reveal(target: &std::path::Path) -> Result<()> {
    std::process::Command::new("open")
        .arg("-R")
        .arg(target)
        .spawn()
        .map_err(|err| AppError::io("file.unwritable", &err))?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn reveal(target: &std::path::Path) -> Result<()> {
    let dir = target.parent().unwrap_or(target);
    std::process::Command::new("xdg-open")
        .arg(dir)
        .spawn()
        .map_err(|err| AppError::io("file.unwritable", &err))?;
    Ok(())
}

#[tauri::command]
pub fn rename_path(from: String, to: String) -> Result<()> {
    let source = normalize(&from)?;
    let target = normalize(&to)?;
    talc_vault::rename_path(&source, &target)
}

/// 删除 = 移进 `<root>/.talc/trash/`，返回新位置。
#[tauri::command]
pub fn trash_path(root: String, path: String) -> Result<String> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::trash_path(&base, &target)
}

#[tauri::command]
pub fn list_trash(root: String) -> Result<Vec<TrashEntry>> {
    let base = normalize(&root)?;
    talc_vault::list_trash(&base)
}

#[tauri::command]
pub fn restore_trash(root: String, path: String) -> Result<String> {
    let base = normalize(&root)?;
    let entry = normalize(&path)?;
    talc_vault::restore_trash(&base, &entry)
}

#[tauri::command]
pub fn purge_trash(root: String, path: String) -> Result<()> {
    let base = normalize(&root)?;
    let entry = normalize(&path)?;
    talc_vault::purge_trash(&base, &entry)
}

#[tauri::command]
pub fn empty_trash(root: String) -> Result<()> {
    let base = normalize(&root)?;
    talc_vault::empty_trash(&base)
}

/// 落一张附件（粘贴/拖入的图片），返回相对库根的路径。
#[tauri::command]
pub fn save_attachment(root: String, name: String, data: String) -> Result<String> {
    let base = normalize(&root)?;
    talc_vault::save_attachment(&base, &name, &data)
}

/// 覆盖磁盘前把磁盘版本留一份到 `.talc/conflicts/`。
#[tauri::command]
pub fn write_conflict(root: String, name: String, content: String) -> Result<String> {
    let base = normalize(&root)?;
    talc_vault::write_conflict(&base, &name, &content)
}

/// 改名之后把全库的 `[[旧名]]` 改成新名，返回被改动的文件。
#[tauri::command]
pub fn rewrite_links(root: String, from: String, to: String) -> Result<Vec<String>> {
    let base = normalize(&root)?;
    talc_vault::rewrite_links(&base, &from, &to)
}

#[tauri::command]
pub fn list_tree(path: String, depth: Option<usize>) -> Result<Vec<Node>> {
    let target = normalize(&path)?;
    talc_vault::list_tree(&target, depth.unwrap_or(4))
}

#[tauri::command]
pub fn search_text(path: String, query: String, limit: Option<usize>) -> Result<Vec<Hit>> {
    let root = normalize(&path)?;
    talc_vault::search_text(&root, &query, limit.unwrap_or(80))
}

#[tauri::command]
pub fn ensure_daily(path: String, date: String) -> Result<String> {
    let root = normalize(&path)?;
    talc_vault::ensure_daily(&root, &date)
}

#[tauri::command]
pub fn detect_site(path: String) -> Result<Option<SiteProfile>> {
    let target = normalize(&path)?;
    Ok(talc_site::detect(&target))
}

#[tauri::command]
pub fn render_markdown(source: String) -> Result<String> {
    let front = talc_md::split(&source);
    Ok(talc_md::render(&front.body))
}

/// 用系统默认浏览器打开链接。
///
/// 只放行 http/https/mailto：这个命令能起进程，白名单之外的协议一律拒绝，
/// 免得文档里一个 `file://` 或自定义 scheme 就能拉起本机程序。
#[tauri::command]
pub fn open_external(url: String) -> Result<()> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    let allowed = ["http://", "https://", "mailto:"]
        .iter()
        .any(|scheme| lower.starts_with(scheme));
    if !allowed {
        return Err(AppError::new("link.blocked", trimmed));
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|err| AppError::io("link.failed", &err))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|err| AppError::io("link.failed", &err))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|err| AppError::io("link.failed", &err))?;
    }

    Ok(())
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

#[tauri::command]
pub fn git_diff(
    path: String,
    file: Option<String>,
    staged: Option<bool>,
    commit: Option<String>,
) -> Result<String> {
    let target = normalize(&path)?;
    talc_git::diff(
        &target,
        file.as_deref(),
        staged.unwrap_or(false),
        commit.as_deref(),
    )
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
pub fn git_conflicts(path: String) -> Result<Vec<String>> {
    let target = normalize(&path)?;
    talc_git::conflicts(&target)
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

#[tauri::command]
pub fn find_backlinks(path: String, target: String) -> Result<Vec<Backlink>> {
    let root = normalize(&path)?;
    talc_vault::find_backlinks(&root, &target)
}

#[tauri::command]
pub fn list_articles(path: String) -> Result<Vec<Article>> {
    let target = normalize(&path)?;
    Ok(talc_site::list_articles(&target))
}

#[tauri::command]
pub fn new_article(path: String, title: String, date: String) -> Result<String> {
    let root = normalize(&path)?;
    talc_site::create_article(&root, &title, &date)
}

#[tauri::command]
pub fn check_document(path: Option<String>, source: String) -> Result<Vec<Issue>> {
    let document = match path {
        Some(value) if !value.trim().is_empty() => Some(normalize(&value)?),
        _ => None,
    };
    Ok(talc_site::check(document.as_deref(), &source))
}
