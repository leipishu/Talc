//! Thin IPC surface. Everything here validates input, delegates to a crate and
//! returns a structured error; no business logic lives in this file.

use std::path::PathBuf;

use talc_core::{normalize, AppError, Result};
use talc_git::RepoStatus;
use talc_index::{
    GraphData, GraphQuery, Heading, IndexStatus, LinkInfo, NoteBrief, RenameReport, ReplaceReport,
    SearchResult, TagNode,
};
use talc_site::{Article, Issue, SiteProfile};
use talc_vault::{Backlink, Hit, Node, Stamp, TrashEntry};
use tauri::{AppHandle, State};

use crate::index_host::IndexHost;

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

/// 批量指纹：冲突轮询一次问完所有打开的文件，不要每个标签一次往返。
/// 单条失败返回 `None`（文件被删/被占用），由调用方决定下一轮再试。
#[tauri::command]
pub fn notes_stamps(paths: Vec<String>) -> Result<Vec<Option<Stamp>>> {
    let mut out = Vec::with_capacity(paths.len());
    for path in paths {
        let stamp = normalize(&path)
            .ok()
            .and_then(|target| talc_vault::stamp(&target).ok());
        out.push(stamp);
    }
    Ok(out)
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

/// 保存正文：覆盖之前先在 `.talc/snapshots/` 留一份，返回快照 id。
#[tauri::command]
pub fn notes_save(
    root: String,
    path: String,
    content: String,
    encoding: Option<String>,
) -> Result<Option<u64>> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::write_text_with_snapshot_encoded(
        &base,
        &target,
        &content,
        encoding.as_deref().unwrap_or("utf-8"),
    )
}

#[tauri::command]
pub fn notes_read_encoded(root: String, path: String) -> Result<talc_vault::DecodedText> {
    let _ = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::read_text_detected(&target)
}

#[tauri::command]
pub fn notes_snapshots(root: String, path: String) -> Result<Vec<talc_vault::Snapshot>> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::list_snapshots(&base, &target)
}

/// 读某一版快照。回滚由前端把文本放回编辑器，后端不直接写盘——
/// 否则会覆盖用户还没保存的改动。
#[tauri::command]
pub fn notes_snapshot_read(root: String, path: String, id: u64) -> Result<String> {
    let base = normalize(&root)?;
    let target = normalize(&path)?;
    talc_vault::read_snapshot(&base, &target, id)
}

/// 落一张附件（粘贴/拖入的图片），返回相对库根的路径。
#[tauri::command]
pub fn notes_probe_obsidian(root: String) -> Result<talc_vault::ObsidianProfile> {
    let base = normalize(&root)?;
    talc_vault::probe_obsidian(&base)
}

#[tauri::command]
pub fn save_attachment(
    root: String,
    name: String,
    data: String,
    dir: Option<String>,
) -> Result<String> {
    let base = normalize(&root)?;
    talc_vault::save_attachment(&base, &name, &data, dir.as_deref())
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
pub fn new_article(
    path: String,
    title: String,
    date: String,
    dir: Option<String>,
    draft: Option<bool>,
) -> Result<String> {
    let root = normalize(&path)?;
    talc_site::create_article(&root, &title, &date, dir.as_deref(), draft.unwrap_or(true))
}

#[tauri::command]
pub fn check_document(path: Option<String>, source: String) -> Result<Vec<Issue>> {
    let document = match path {
        Some(value) if !value.trim().is_empty() => Some(normalize(&value)?),
        _ => None,
    };
    Ok(talc_site::check(document.as_deref(), &source))
}

// ── 笔记索引 ────────────────────────────────────────────────────────────────
// 索引常驻在 `IndexHost` 里，命令只做三件事：确认库根、转发、把结果原样返回。
// 全部 async + spawn_blocking：同步命令跑在主线程上，构建一次索引就会卡住窗口。

/// 请求里的库根与当前索引不一致时先打开它。切换库、重启后第一次查询都走这里。
fn ensure_index(app: &AppHandle, host: &IndexHost, root: &str) -> Result<PathBuf> {
    let base = normalize(root)?;
    if host.root().as_deref() != Some(base.as_path()) {
        host.open(app, &base)?;
    }
    Ok(base)
}

#[tauri::command]
pub async fn notes_index_open(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
) -> Result<IndexStatus> {
    let host = host.inner().clone();
    host.run(move |host| {
        let base = normalize(&root)?;
        host.open(&app, &base)
    })
    .await
}

#[tauri::command]
pub fn notes_index_status(host: State<'_, IndexHost>) -> IndexStatus {
    host.status()
}

#[tauri::command]
pub async fn notes_index_rebuild(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
) -> Result<IndexStatus> {
    let host = host.inner().clone();
    host.run(move |host| {
        let base = normalize(&root)?;
        host.rebuild(&app, &base)
    })
    .await
}

#[tauri::command]
pub fn notes_index_close(host: State<'_, IndexHost>) {
    host.close();
}

/// 全库轻量列表：快速切换、双链补全、本地链接解析都靠它。
#[tauri::command]
pub async fn notes_meta(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
) -> Result<Vec<NoteBrief>> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        host.read(|index| index.briefs())
    })
    .await
}

/// 增量元数据：索引事件只带变更路径，前端按路径补列表，不再整库重取。
#[tauri::command]
pub async fn notes_briefs(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    paths: Vec<String>,
) -> Result<Vec<NoteBrief>> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        host.read(|index| index.briefs_of(&paths))
    })
    .await
}

#[tauri::command]
pub async fn notes_search(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    query: String,
    limit: Option<usize>,
) -> Result<SearchResult> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        host.read(|index| index.search(&query, limit.unwrap_or(500)))
    })
    .await
}

/// 替换：先写盘，再让索引重读被改过的文件，最后把报告交给前端。
#[tauri::command]
pub async fn notes_replace(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    query: String,
    replacement: String,
    skip: Option<Vec<String>>,
) -> Result<ReplaceReport> {
    let host = host.inner().clone();
    host.run(move |host| {
        let base = ensure_index(&app, &host, &root)?;
        let skip = skip.unwrap_or_default();
        let report = host.read(|index| index.replace(&query, &replacement, &skip))??;
        if !report.files.is_empty() {
            host.write(|index| index.reload(&base, &report.files))?;
        }
        Ok(report)
    })
    .await
}

#[tauri::command]
pub async fn notes_links(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    path: String,
) -> Result<LinkInfo> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        host.read(|index| index.links_of(&path))
    })
    .await
}

#[tauri::command]
pub async fn notes_headings(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    path: String,
) -> Result<Vec<Heading>> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        host.read(|index| index.headings(&path))
    })
    .await
}

#[tauri::command]
pub async fn notes_tags(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
) -> Result<Vec<TagNode>> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        host.read(|index| index.tags())
    })
    .await
}

/// 图谱数据。过滤与局部跳数都在索引里算，前端只拿节点与边。
/// 取数条件收成一个 `GraphQuery` 参数：命令签名只留四个位置，
/// 加一个过滤项不必再动前端与命令两处。
#[tauri::command]
pub async fn notes_graph(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    query: Option<GraphQuery>,
) -> Result<GraphData> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        let query = query.unwrap_or_default();
        host.read(|index| index.graph(&query))
    })
    .await
}

#[tauri::command]
pub async fn notes_rename(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    from: String,
    to: String,
    update_links: Option<bool>,
    skip: Option<Vec<String>>,
) -> Result<RenameReport> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        let skip = skip.unwrap_or_default();
        host.write(|index| index.rename(&from, &to, update_links.unwrap_or(true), &skip))
    })
    .await
}

#[tauri::command]
pub async fn notes_resolve(
    app: AppHandle,
    host: State<'_, IndexHost>,
    root: String,
    from: String,
    target: String,
) -> Result<Option<String>> {
    let host = host.inner().clone();
    host.run(move |host| {
        ensure_index(&app, &host, &root)?;
        host.read(|index| index.resolve(&from, &target))
    })
    .await
}
