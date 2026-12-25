//! 子模块命令：与 `git` 文件一样只做路径规范化与转发。

use talc_core::{codes, normalize, AppError, Result};
use talc_git::GitOutcome;

async fn blocking<T, F>(work: F) -> Result<T>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|err| AppError::new(codes::GIT_FAILED, err.to_string()))?
}

#[tauri::command]
pub async fn git_submodule_update(path: String, target: Option<String>) -> Result<GitOutcome> {
    let root = normalize(&path)?;
    blocking(move || talc_git::submodule_update(&root, target.as_deref())).await
}

#[tauri::command]
pub async fn git_submodule_sync(path: String) -> Result<GitOutcome> {
    let root = normalize(&path)?;
    blocking(move || talc_git::submodule_sync(&root)).await
}
