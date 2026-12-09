//! 系统集成：`.md` 文件关联与"从资源管理器打开"的入口。
//!
//! 关联本身在 `talc-assoc`，这里只做三件事：校验图标风格、把打包进来的
//! 图标定位到真实路径、把结果转发给 crate。图标路径要在这里解析，因为只有
//! `AppHandle` 知道资源目录在哪（开发时是 `src-tauri/icons`，装完之后是安装目录）。

use std::path::PathBuf;

use tauri::{AppHandle, Manager, State};

use crate::open_files::OpenQueue;
use talc_core::{codes, AppError};

/// 两套图标：浅色给浅色资源管理器，深色给深色主题。名字即文件名。
const STYLES: [&str; 2] = ["light", "dark"];

fn icon_of(app: &AppHandle, style: &str) -> Result<PathBuf, AppError> {
    if !STYLES.contains(&style) {
        return Err(AppError::new(
            codes::PATH_EMPTY,
            format!("unknown style {style}"),
        ));
    }
    let name = format!("md-file-{style}.ico");
    let mut candidates: Vec<PathBuf> = Vec::new();
    // 装完之后：资源跟着 exe 落在安装目录
    if let Ok(dir) = app.path().resource_dir() {
        candidates.push(dir.join(&name));
    }
    // 便携版 / 直接跑 target 目录
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join(&name));
        }
    }
    // 开发时：资源目录指向 target，图标还在源码树里
    if let Some(dir) = option_env!("CARGO_MANIFEST_DIR") {
        candidates.push(PathBuf::from(dir).join("icons").join(&name));
    }

    candidates
        .into_iter()
        .find(|path| path.is_file())
        .ok_or_else(|| AppError::new(codes::FILE_NOT_FOUND, format!("{name} is not bundled")))
}

#[tauri::command]
pub fn file_assoc_status() -> talc_assoc::Association {
    talc_assoc::status()
}

/// 注册关联。`style` 只是图标风格，注册表里的命令与 ProgID 不变。
#[tauri::command]
pub fn file_assoc_apply(app: AppHandle, style: String) -> Result<(), AppError> {
    let icon = icon_of(&app, &style)?;
    let exe = std::env::current_exe().map_err(|error| AppError::io(codes::PATH_CWD, &error))?;
    talc_assoc::apply(&exe, &icon)
}

#[tauri::command]
pub fn file_assoc_open_settings() -> Result<(), AppError> {
    talc_assoc::open_default_apps()
}

/// 取走启动时排队的外部文件。冷启动不推事件，只排队：前端挂监听之前推出去
/// 的事件没人接，路径就丢了；让它主动来取，顺序由前端决定。
#[tauri::command]
pub fn take_open_files(queue: State<'_, OpenQueue>) -> Vec<String> {
    queue.take()
}
