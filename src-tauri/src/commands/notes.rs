//! 笔记索引命令：全部走 `IndexHost`，同步命令会卡住窗口，所以一律 async。

use std::path::PathBuf;

use talc_core::{normalize, Result};
use talc_index::{
    GraphData, GraphQuery, Heading, IndexStatus, LinkInfo, NoteBrief, RenameReport, ReplaceReport,
    SearchResult, TagNode,
};
use tauri::{AppHandle, State};

use crate::index_host::IndexHost;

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
