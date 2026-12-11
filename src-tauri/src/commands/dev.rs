//! 开发服务器与预览：起停、日志、代理转发、装依赖。
//!
//! 从 `site.rs` 拆出来的：那边是文章库与发布检查，这里是"把站点跑起来"。
//! 命令名一个都没改，`lib.rs` 的注册表按原样引用。

use std::sync::Arc;

use talc_core::{codes, normalize, AppError, Result};
use tauri::{AppHandle, Emitter};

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

/// 这个站点能跑的命令清单：装依赖、构建、清理、发布……
///
/// 清单在 Rust 里算（框架与锁文件都在那边），界面只负责画。
#[tauri::command]
pub fn site_scripts(path: String) -> Result<Vec<talc_site::SiteScript>> {
    let root = normalize(&path)?;
    Ok(talc_site::site_scripts(&root))
}

/// 跑一条命令。`npm install` 要几十秒到几分钟，同步跑会把界面卡住，
/// 所以走后台任务：进度与输出从 `site://task` 回来，取消走 `site_theme_cancel`。
///
/// 拒绝的两种情形：命令不认识、工具不在 PATH 里（装了 Node 但没进 PATH 时
/// 按钮不该假装能按）。
#[tauri::command]
pub fn dev_run_task(app: AppHandle, path: String, id: String) -> Result<talc_site::InstallResult> {
    let root = normalize(&path)?;
    let Some(command) = talc_site::script_command(&root, &id) else {
        return Ok(refused("unknown_script"));
    };
    if !command.available {
        return Ok(refused("no_tool"));
    }

    let spec = talc_job::Spec {
        program: command.program,
        args: command.args,
        cwd: root,
    };
    let handle = app.clone();
    let on_event: talc_job::OnEvent = Arc::new(move |event| {
        let _ = handle.emit("site://task", &event);
    });
    let job = talc_job::start(spec, on_event)?;
    Ok(talc_site::InstallResult {
        applied: true,
        reason: None,
        job: Some(job),
    })
}

/// 没开始跑：把原因带回去，界面据此说人话。
fn refused(reason: &str) -> talc_site::InstallResult {
    talc_site::InstallResult {
        applied: false,
        reason: Some(reason.to_string()),
        job: None,
    }
}
