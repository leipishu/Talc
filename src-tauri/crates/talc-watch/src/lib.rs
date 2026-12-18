//! 库级文件监听。
//!
//! 只做一件事：把"磁盘上发生了很多次小改动"折叠成"安静 300ms 之后的一批路径"。
//! 索引怎么更新、事件怎么广播都在上层——这一层不认识索引，也不认识 Tauri。
//!
//! 监听会丢事件（git checkout、网络盘、句柄上限），所以上层还必须做定期对账。
//! 这里的 `rescan` 标记只表示"监听自己知道漏了"，不能当作完备性保证。

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use talc_core::{codes, AppError, Result};

/// 安静多久算"这一批改完了"。
pub const DEBOUNCE: Duration = Duration::from_millis(300);
/// 事件一直不停时的兜底：最多攒这么久就先发一批，别让界面一直等。
const MAX_WAIT: Duration = Duration::from_secs(2);

/// 不进索引的目录。后五个是静态站点的**构建产物**：开发服务器一直在写它们，
/// 不排除的话每存一次盘文章列表就抖一次。
const SKIP: [&str; 9] = [
    ".talc",
    ".git",
    "node_modules",
    "dist",
    "public",
    "_site",
    ".docusaurus",
    "resources",
    "target",
];

#[derive(Debug, Clone, Default)]
pub struct Batch {
    pub paths: Vec<PathBuf>,
    /// 监听报告溢出（或自身出错）：上层应当全量重建，而不是只处理这批路径。
    pub rescan: bool,
}

fn ignored(path: &Path) -> bool {
    path.components().any(|part| {
        let name = part.as_os_str().to_string_lossy();
        SKIP.contains(&name.as_ref())
    }) || path
        .file_name()
        .map(|name| {
            let name = name.to_string_lossy();
            name.ends_with('~')
                || name.ends_with(".tmp")
                || name.ends_with(".talc-tmp")
                // Hugo 的构建锁：开发服务器启动/退出时各写一次
                || name == ".hugo_build.lock"
        })
        .unwrap_or(false)
}

pub struct Watch {
    stop: Arc<AtomicBool>,
    /// 保留 watcher：drop 它会关闭事件通道，监听线程随之退出。
    watcher: Option<RecommendedWatcher>,
}

impl Watch {
    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        self.watcher = None;
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

/// 开始监听。`on_batch` 在后台线程里被调用，不要在里面做重活。
pub fn start<F>(root: &Path, on_batch: F) -> Result<Watch>
where
    F: Fn(Batch) + Send + 'static,
{
    if !root.is_dir() {
        return Err(AppError::new(
            codes::VAULT_NOT_FOUND,
            root.display().to_string(),
        ));
    }

    let (tx, rx) = channel();
    let mut watcher = notify::recommended_watcher(move |event| {
        // 发送失败说明接收端已经退出，丢掉即可
        let _ = tx.send(event);
    })
    .map_err(|err| AppError::new(codes::WATCH_FAILED, err.to_string()))?;

    watcher
        .watch(root, RecursiveMode::Recursive)
        .map_err(|err| AppError::new(codes::WATCH_FAILED, err.to_string()))?;

    let stop = Arc::new(AtomicBool::new(false));
    let flag = Arc::clone(&stop);

    std::thread::spawn(move || {
        let mut pending: HashSet<PathBuf> = HashSet::new();
        let mut rescan = false;
        let mut first: Option<Instant> = None;

        loop {
            if flag.load(Ordering::Relaxed) {
                break;
            }

            match rx.recv_timeout(DEBOUNCE) {
                Ok(Ok(event)) => {
                    if event.need_rescan() {
                        rescan = true;
                    }
                    for path in event.paths {
                        if !ignored(&path) {
                            pending.insert(path);
                        }
                    }
                    first.get_or_insert_with(Instant::now);
                    if first.is_some_and(|at| at.elapsed() >= MAX_WAIT) {
                        emit(&mut pending, &mut rescan, &mut first, &on_batch);
                    }
                }
                Ok(Err(_)) => {
                    // 监听自身报错：让上层做一次全量对账
                    rescan = true;
                    first.get_or_insert_with(Instant::now);
                }
                Err(RecvTimeoutError::Timeout) => {
                    emit(&mut pending, &mut rescan, &mut first, &on_batch);
                }
                Err(RecvTimeoutError::Disconnected) => break,
            }
        }
    });

    Ok(Watch {
        stop,
        watcher: Some(watcher),
    })
}

fn emit<F>(pending: &mut HashSet<PathBuf>, rescan: &mut bool, first: &mut Option<Instant>, on: &F)
where
    F: Fn(Batch),
{
    if pending.is_empty() && !*rescan {
        return;
    }
    let mut paths: Vec<PathBuf> = pending.drain().collect();
    paths.sort();
    let batch = Batch {
        paths,
        rescan: *rescan,
    };
    *rescan = false;
    *first = None;
    on(batch);
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn ignores_tool_directories_and_temp_files() {
        assert!(ignored(Path::new("/v/.talc/index/index.v1")));
        assert!(ignored(Path::new("/v/node_modules/a.md")));
        assert!(ignored(Path::new("/v/笔记.md~")));
        assert!(ignored(Path::new("/v/笔记.talc-tmp")));
        assert!(!ignored(Path::new("/v/日记/2026-12-04.md")));
    }

    /// 开发服务器会持续写构建产物，这些目录必须排除，
    /// 否则每存一次盘文章列表就重建一次。
    #[test]
    fn ignores_build_output() {
        assert!(ignored(Path::new("/v/public/index.html")));
        assert!(ignored(Path::new("/v/_site/a/index.html")));
        assert!(ignored(Path::new("/v/.docusaurus/routes.js")));
        assert!(ignored(Path::new("/v/resources/_gen/x.css")));
        assert!(ignored(Path::new("/v/.hugo_build.lock")));
    }

    #[test]
    fn reports_missing_root() {
        let missing = std::env::temp_dir().join("talc-watch-does-not-exist");
        match start(&missing, |_| {}) {
            Err(err) => assert_eq!(err.code, "vault.not_found"),
            Ok(_) => panic!("missing root should not be watched"),
        }
    }

    #[test]
    fn folds_events_into_one_batch() {
        let dir = std::env::temp_dir().join(format!("talc-watch-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        let (tx, rx) = channel();
        let mut watch = start(&dir, move |batch| {
            let _ = tx.send(batch);
        })
        .unwrap();

        std::fs::write(dir.join("a.md"), "# a\n").unwrap();
        std::fs::write(dir.join("b.md"), "# b\n").unwrap();

        let batch = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(!batch.paths.is_empty());
        assert!(!batch.rescan);
        watch.stop();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn emit_sorts_paths_and_clears_rescan() {
        let mut pending = HashSet::new();
        pending.insert(PathBuf::from("/v/b.md"));
        pending.insert(PathBuf::from("/v/a.md"));
        let mut rescan = true;
        let mut first = Some(Instant::now());
        let (tx, rx) = channel();

        emit(&mut pending, &mut rescan, &mut first, &|batch| {
            let _ = tx.send(batch);
        });
        let batches: Vec<Batch> = rx.try_iter().collect();

        assert_eq!(batches.len(), 1);
        assert_eq!(
            batches[0].paths,
            vec![PathBuf::from("/v/a.md"), PathBuf::from("/v/b.md")]
        );
        assert!(batches[0].rescan);
        assert!(pending.is_empty());
        assert!(!rescan);
        assert!(first.is_none());
    }
}
