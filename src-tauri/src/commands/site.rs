//! 站点命令：文章库、搜索、新建文章、发布前检查。

use std::sync::Arc;

use talc_core::{codes, normalize, AppError, Result};
use tauri::{AppHandle, Emitter};

use talc_site::{
    Article, ConfigEntry, ConfigFileInfo, DataFile, InstallResult, Issue, PatchResult, Section,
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

/// 全部配置文件：主配置、主题配置、数据表、翻译表、侧栏与 schema。
/// 代码编辑器按这份清单工作——它同时是写回的白名单。
#[tauri::command]
pub fn site_config_files(path: String) -> Result<Vec<ConfigFileInfo>> {
    let root = normalize(&path)?;
    Ok(talc_site::list_config_files(&root))
}

/// 读一份配置的原文。只认清单里的文件，任意相对路径一律拒绝。
#[tauri::command]
pub fn site_read_config(path: String, file: String) -> Result<String> {
    let root = normalize(&path)?;
    talc_site::read_config(&root, &file)
}

/// 整份写回配置原文：写前备份到 `.talc/backup`，内容没变则不写。
#[tauri::command]
pub fn site_write_config(path: String, file: String, text: String) -> Result<PatchResult> {
    let root = normalize(&path)?;
    talc_site::write_config(&root, &file, &text)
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
///
/// Windows 上目录被别的程序占着时 `rename` 会失败，稍等再试一次——
/// 开发服务器、编辑器、资源管理器预览都可能短暂持有句柄。
#[tauri::command]
pub fn site_theme_remove(path: String, name: String) -> Result<String> {
    let root = normalize(&path)?;
    let target = talc_site::remove_target(&root, &name)?;

    match talc_vault::trash_path(&root, &target) {
        Ok(done) => Ok(done),
        Err(first) => {
            std::thread::sleep(std::time::Duration::from_millis(150));
            talc_vault::trash_path(&root, &target).map_err(|_| first)
        }
    }
}

/// 装主题：检查通过后把 `git clone` 丢到后台，立刻返回任务 id。
///
/// 以前是同步 `output()`，克隆一个主题要几十秒，界面直接「未响应」。
/// 现在进度走 `theme://install` 事件，`site_theme_cancel` 能中止。
#[tauri::command]
pub fn site_theme_install(
    app: AppHandle,
    path: String,
    repo: String,
    target: String,
) -> Result<InstallResult> {
    let root = normalize(&path)?;
    if let Some(refused) = talc_site::check_install(&root, &repo, &target) {
        return Ok(refused);
    }

    let dir = root.join(&target);
    let spec = talc_job::Spec {
        program: "git".to_string(),
        args: vec![
            "clone".to_string(),
            "--depth".to_string(),
            "1".to_string(),
            // 不加这个，git 认为 stderr 不是终端，一行进度都不打
            "--progress".to_string(),
            repo.clone(),
            dir.to_string_lossy().to_string(),
        ],
        cwd: root.clone(),
    };

    let handle = app.clone();
    let root_done = root.clone();
    let target_done = target.clone();
    let on_event: talc_job::OnEvent = Arc::new(move |event| {
        match event.state {
            // 克隆成功才写 `theme:`；失败或取消都不动配置
            talc_job::JobState::Done => {
                let _ = talc_site::finish_install(&root_done, &target_done);
            }
            talc_job::JobState::Failed | talc_job::JobState::Cancelled => {
                // 半成品不能留：下次安装会撞「目录已存在」
                let _ = std::fs::remove_dir_all(root_done.join(&target_done));
            }
            talc_job::JobState::Running => {}
        }
        let _ = handle.emit("theme://install", &event);
    });

    let job = talc_job::start(spec, on_event)?;
    Ok(InstallResult {
        applied: true,
        reason: None,
        job: Some(job),
    })
}

/// 机器上有没有 git：没有就别让安装按钮假装能用。
#[tauri::command]
pub fn site_git_available() -> Result<bool> {
    Ok(talc_site::git_available())
}

/// 取消正在跑的安装 / 更新。
#[tauri::command]
pub fn site_theme_cancel(job: u32) -> Result<bool> {
    Ok(talc_job::cancel(job))
}

/// 更新主题：`git pull --ff-only` 同样走后台，本地改过就失败，不覆盖。
#[tauri::command]
pub fn site_theme_update(app: AppHandle, path: String, name: String) -> Result<InstallResult> {
    let root = normalize(&path)?;
    let Some(theme) = talc_site::list_themes(&root)
        .into_iter()
        .find(|item| item.name == name && item.source == talc_site::ThemeSource::Folder)
    else {
        return Ok(InstallResult {
            applied: false,
            reason: Some("unknown".to_string()),
            job: None,
        });
    };

    let dir = root.join(&theme.path);
    if !dir.join(".git").exists() {
        return Ok(InstallResult {
            applied: false,
            reason: Some("not_git".to_string()),
            job: None,
        });
    }

    let spec = talc_job::Spec {
        program: "git".to_string(),
        args: vec![
            "-C".to_string(),
            dir.to_string_lossy().to_string(),
            "pull".to_string(),
            "--ff-only".to_string(),
            "--progress".to_string(),
        ],
        cwd: root,
    };

    let handle = app.clone();
    let on_event: talc_job::OnEvent = Arc::new(move |event| {
        let _ = handle.emit("theme://install", &event);
    });

    let job = talc_job::start(spec, on_event)?;
    Ok(InstallResult {
        applied: true,
        reason: None,
        job: Some(job),
    })
}

/// 站点级检查：描述符冲突、引用未定义。与单文档检查互补。
#[tauri::command]
pub fn site_check(path: String) -> Result<Vec<SiteIssue>> {
    let root = normalize(&path)?;
    Ok(talc_site::check_site(&root))
}

/// 按框架脚手架建一个站点。目录必须是空的（或还不存在）：已经有站点的目录
/// 直接拒绝，理由见 `talc_site::create_site`。
#[tauri::command]
pub fn site_create(options: talc_site::NewSiteOptions) -> Result<talc_site::NewSite> {
    // 根目录过一遍 normalize：`~/blog` 这种写法要在建目录之前就展开，
    // 否则会在工作目录下建出一个名叫 `~` 的文件夹。
    let root = normalize(&options.root)?;
    let options = talc_site::NewSiteOptions {
        root: root.display().to_string(),
        ..options
    };
    talc_site::create_site(&options)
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
    // 界面上按钮已经灰了，这里再挡一道：起一个不存在的程序只会得到
    // 一句 `program not found`，不如直接说清楚缺什么
    if !command.available {
        return Err(AppError::new(
            codes::DEV_SPAWN_FAILED,
            format!("{} is not on PATH", command.tool),
        ));
    }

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

/// 预览转发端口：把站点接到本地一个端口上，返回 iframe 该用的地址。
///
/// 跨源 iframe 读不到自己的地址（`location.href` / `reload()` 都是 SecurityError），
/// 「重新加载」只能回到应用唯一知道的根。走代理之后请求路径在代理这一层看得见，
/// `preview_path` 就能把它交回前端，重载才停得住。
#[tauri::command]
pub fn preview_proxy(url: String) -> Result<String> {
    talc_dev::proxy::ensure(&url)
}

/// 代理记住的最后一个页面路径（含查询串）。没导航过就是 `/`。
#[tauri::command]
pub fn preview_path() -> String {
    talc_dev::proxy::last_path()
}

#[tauri::command]
pub fn dev_log(path: String) -> Result<Vec<String>> {
    let root = normalize(&path)?;
    Ok(talc_dev::log(&root))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn fixture(tag: &str) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!("talc-cmd-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("content/posts")).unwrap();
        std::fs::create_dir_all(root.join("themes/paper/.git")).unwrap();
        std::fs::write(root.join("hugo.toml"), "theme = \"paper\"\n").unwrap();
        std::fs::write(root.join("themes/paper/theme.toml"), "name = \"paper\"\n").unwrap();
        root
    }

    #[test]
    fn removes_a_folder_theme_into_trash() {
        let root = fixture("remove");
        let done = site_theme_remove(root.display().to_string(), "paper".to_string());
        println!("remove result: {:?}", done.as_ref().map_err(|err| err.code));

        assert!(done.is_ok());
        assert!(!root.join("themes/paper").exists());

        let _ = std::fs::remove_dir_all(&root);
    }
}
