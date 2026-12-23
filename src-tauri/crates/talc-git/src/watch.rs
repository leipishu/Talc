//! `.git` 目录监听：仓库引用、索引、HEAD 或操作状态变化时去抖回调一次。
//!
//! 终端里执行 checkout / commit / fetch、外部工具切分支，面板都要跟着刷新；
//! 库级监听（`talc-watch`）故意忽略 `.git`，所以这里单独盯 git 目录。
//! 只关心会改变面板显示的文件，`objects/` 与 `*.lock` 一律忽略。

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use talc_core::{codes, AppError, Result};

/// 安静多久算"这一轮 git 操作结束了"。
const DEBOUNCE: Duration = Duration::from_millis(200);
/// 事件一直不停时的兜底。
const MAX_WAIT: Duration = Duration::from_millis(800);

pub struct GitWatch {
    stop: Arc<AtomicBool>,
    watcher: Option<RecommendedWatcher>,
}

impl GitWatch {
    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        self.watcher = None;
    }
}

impl Drop for GitWatch {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

fn relevant(path: &Path) -> bool {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_default();
    if name.ends_with(".lock") {
        return false;
    }
    let text = path.to_string_lossy().replace('\\', "/");
    !text.contains("/objects/")
}

/// 开始监听 `git_dir`。`on_change` 在后台线程里被调用，不要在里面做重活。
pub fn start_git_watch<F>(git_dir: &Path, on_change: F) -> Result<GitWatch>
where
    F: Fn() + Send + 'static,
{
    if !git_dir.is_dir() {
        return Err(AppError::new(
            codes::WATCH_FAILED,
            git_dir.display().to_string(),
        ));
    }
    let (tx, rx) = channel();
    let mut watcher = notify::recommended_watcher(move |event| {
        let _ = tx.send(event);
    })
    .map_err(|err| AppError::new(codes::WATCH_FAILED, err.to_string()))?;
    watcher
        .watch(git_dir, RecursiveMode::Recursive)
        .map_err(|err| AppError::new(codes::WATCH_FAILED, err.to_string()))?;

    let stop = Arc::new(AtomicBool::new(false));
    let flag = Arc::clone(&stop);
    std::thread::spawn(move || {
        let mut pending = false;
        let mut first: Option<Instant> = None;
        loop {
            if flag.load(Ordering::Relaxed) {
                break;
            }
            match rx.recv_timeout(DEBOUNCE) {
                Ok(Ok(event)) => {
                    if event.paths.iter().any(|path| relevant(path)) {
                        pending = true;
                        let at = *first.get_or_insert_with(Instant::now);
                        if at.elapsed() >= MAX_WAIT {
                            pending = false;
                            first = None;
                            on_change();
                        }
                    }
                }
                Ok(Err(_)) => {
                    pending = true;
                    first.get_or_insert_with(Instant::now);
                }
                Err(RecvTimeoutError::Timeout) => {
                    if pending {
                        pending = false;
                        first = None;
                        on_change();
                    }
                }
                Err(RecvTimeoutError::Disconnected) => break,
            }
        }
    });

    Ok(GitWatch {
        stop,
        watcher: Some(watcher),
    })
}
