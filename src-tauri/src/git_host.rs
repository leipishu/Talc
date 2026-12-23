//! Git 宿主：按当前库根启停 `.git` 目录监听，把变化广播成 `git://changed`。
//!
//! 与 `index_host.rs` 同一模式：业务逻辑在 crate 里，这里只做装配与事件转发。

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use talc_git::GitWatch;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct GitEvent {
    root: String,
}

#[derive(Default)]
struct State {
    root: Option<PathBuf>,
    watch: Option<GitWatch>,
}

#[derive(Clone, Default)]
pub struct GitHost {
    state: Arc<Mutex<State>>,
}

impl GitHost {
    pub fn new() -> Self {
        Self::default()
    }

    /// 监听 `root` 所在仓库的 git 目录。同一库根重复调用不重启；换库根时先停旧的。
    pub fn watch(&self, app: &AppHandle, root: &Path) -> Result<bool> {
        let git_dir = PathBuf::from(talc_git::git_dir(root)?);
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::new(codes::GIT_FAILED, "state poisoned"))?;
        if guard.root.as_deref() == Some(root) && guard.watch.is_some() {
            return Ok(false);
        }
        if let Some(mut old) = guard.watch.take() {
            old.stop();
        }
        let handle = app.clone();
        let root_text = root.to_string_lossy().replace('\\', "/");
        let watch = talc_git::start_git_watch(&git_dir, move || {
            let _ = handle.emit(
                "git://changed",
                GitEvent {
                    root: root_text.clone(),
                },
            );
        })?;
        guard.root = Some(root.to_path_buf());
        guard.watch = Some(watch);
        Ok(true)
    }
}
