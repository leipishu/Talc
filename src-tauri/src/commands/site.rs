//! 站点命令：文章库、搜索、新建文章、发布前检查。

use std::sync::Arc;

use talc_core::{codes, normalize, AppError, Result};
use tauri::{AppHandle, Emitter};

use talc_site::{
    Article, ConfigEntry, DataFile, InstallResult, Issue, MarketTheme, PatchResult, Section,
    SiteIssue, ThemeInfo,
};

#[tauri::command]
pub fn list_articles(path: String) -> Result<Vec<Article>> {
    let target = normalize(&path)?;
    Ok(talc_site::list_articles(&target))
}

/// 目录分节：标题与顺序来自各框架自己的描述符（`_index.md`、`_category_.yml`）。
#[tauri::command]
pub fn site_sections(path: String) -> Result<Vec<Section>> {
    let target = normalize(&path)?;
    Ok(talc_site::list_sections(&target))
}

/// 配置字典 + 真实取值。只读：写回是另一条路径，带备份与行级补丁。
#[tauri::command]
pub fn site_config(path: String) -> Result<Vec<ConfigEntry>> {
    let target = normalize(&path)?;
    Ok(talc_site::site_config(&target))
}

/// 改一个标量：只替换命中的那一行，写前备份。拒绝时返回 `applied = false`。
#[tauri::command]
pub fn site_patch_config(
    path: String,
    file: String,
    key: String,
    value: String,
) -> Result<PatchResult> {
    let root = normalize(&path)?;
    talc_site::patch_config(&root, &file, &key, &value)
}

/// 博客搜索：查询语法见 `talc_site::search_articles`。`limit` 由调用方给，
/// 缺省取 200——侧栏一次画不出更多，翻页不如收窄查询。
#[tauri::command]
pub fn search_articles(
    path: String,
    query: String,
    limit: Option<usize>,
) -> Result<talc_site::ArticleSearch> {
    let target = normalize(&path)?;
    Ok(talc_site::search_articles(
        &target,
        &query,
        limit.unwrap_or(200),
    ))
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

/// 数据文件：`tags.yml` / `authors.yml` / `data/*.yaml`，按「条目 → 字段」读出来。
#[tauri::command]
pub fn site_data(path: String) -> Result<Vec<DataFile>> {
    let root = normalize(&path)?;
    Ok(talc_site::list_data(&root))
}

/// 改数据表里的一个字段。列表形式（`- name: x`）只读。
#[tauri::command]
pub fn site_patch_data(
    path: String,
    file: String,
    entry: String,
    field: String,
    value: String,
) -> Result<PatchResult> {
    let root = normalize(&path)?;
    talc_site::patch_entry(&root, &file, &entry, &field, &value)
}

/// 已装主题：目录型可删，npm 型只能换，代码型只提示。
#[tauri::command]
pub fn site_themes(path: String) -> Result<Vec<ThemeInfo>> {
    let root = normalize(&path)?;
    Ok(talc_site::list_themes(&root))
}

/// 换主题：只改配置里的一行。
#[tauri::command]
pub fn site_theme_switch(path: String, name: String) -> Result<PatchResult> {
    let root = normalize(&path)?;
    talc_site::switch_theme(&root, &name)
}

/// 删主题：移进回收站（复用 vault 那一套，含 original 索引），不是真删。
#[tauri::command]
pub fn site_theme_remove(path: String, name: String) -> Result<String> {
    let root = normalize(&path)?;
    let target = talc_site::remove_target(&root, &name)?;
    talc_vault::trash_path(&root, &target)
}

/// 主题市场：随应用发布的索引，只列当前框架可用的。
#[tauri::command]
pub fn site_market(path: String) -> Result<Vec<MarketTheme>> {
    let root = normalize(&path)?;
    Ok(talc_site::market_themes(&root))
}

/// 装主题：`git clone --depth 1`，成功后把 `theme:` 指过去。
///
/// `repo` 与 `target` 可能来自在线索引，所以由 `talc-site` 先做形状校验。
#[tauri::command]
pub fn site_theme_install(path: String, repo: String, target: String) -> Result<InstallResult> {
    let root = normalize(&path)?;
    Ok(talc_site::install_from(&root, &repo, &target))
}

/// 更新主题：只 `git pull --ff-only`，本地改过就失败，不覆盖。
#[tauri::command]
pub fn site_theme_update(path: String, name: String) -> Result<InstallResult> {
    let root = normalize(&path)?;
    talc_site::update_theme(&root, &name)
}

/// 站点级检查：描述符冲突、引用未定义。与单文档检查互补。
#[tauri::command]
pub fn site_check(path: String) -> Result<Vec<SiteIssue>> {
    let root = normalize(&path)?;
    Ok(talc_site::check_site(&root))
}

#[tauri::command]
pub fn check_document(path: Option<String>, source: String) -> Result<Vec<Issue>> {
    let document = match path {
        Some(value) if !value.trim().is_empty() => Some(normalize(&value)?),
        _ => None,
    };
    Ok(talc_site::check(document.as_deref(), &source))
}

/// 站点该跑的开发命令。识别不出框架或没有可用脚本时给 `None`。
#[tauri::command]
pub fn dev_command(path: String) -> Result<Option<talc_site::DevCommand>> {
    let root = normalize(&path)?;
    Ok(talc_site::dev_command(&root))
}

/// 启动开发服务器。状态变化通过 `dev://status` 事件推给前端。
#[tauri::command]
pub fn dev_start(app: AppHandle, path: String) -> Result<talc_dev::DevStatus> {
    let root = normalize(&path)?;
    let command = talc_site::dev_command(&root)
        .ok_or_else(|| AppError::new(codes::DEV_SPAWN_FAILED, root.display().to_string()))?;

    let handle = app.clone();
    let on_change: talc_dev::OnChange = Arc::new(move |status| {
        let _ = handle.emit("dev://status", &status);
    });

    talc_dev::start(
        &root,
        &command.program,
        &command.args,
        command.port,
        on_change,
    )
}

#[tauri::command]
pub fn dev_stop(path: String) -> Result<talc_dev::DevStatus> {
    let root = normalize(&path)?;
    talc_dev::stop(&root)
}

#[tauri::command]
pub fn dev_status(path: String) -> Result<talc_dev::DevStatus> {
    let root = normalize(&path)?;
    Ok(talc_dev::status(&root))
}

/// 这个地址允不允许被 iframe 框。禁止时前端要换成「在浏览器打开」。
#[tauri::command]
pub fn dev_frame_blocked(url: String) -> Result<bool> {
    Ok(talc_dev::frame_blocked(&url))
}

#[tauri::command]
pub fn dev_log(path: String) -> Result<Vec<String>> {
    let root = normalize(&path)?;
    Ok(talc_dev::log(&root))
}
