//! 索引宿主：把 `talc-index` 的索引与 `talc-watch` 的监听装到 Tauri 上。
//!
//! 这里只做装配——持有当前库的索引、把监听事件翻译成增量更新、把 revision
//! 变化广播给前端。业务逻辑在 crate 里，这一层不做解析也不做查询。

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use talc_core::{AppError, Result};
use talc_index::{Index, IndexStatus};
use talc_watch::{Batch, Watch};
use tauri::{AppHandle, Emitter};

/// 30 秒对账：监听丢事件（git checkout、网络盘）时的兜底。
pub const RECONCILE: Duration = Duration::from_secs(30);
/// 缓存落盘的最小间隔：编辑期间不要每次都写几 MB。
const SAVE_EVERY: Duration = Duration::from_secs(30);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct IndexEvent {
    rev: u64,
    changed: Vec<String>,
    state: &'static str,
}

struct State {
    root: Option<PathBuf>,
    index: Option<Index>,
    watch: Option<Watch>,
    dirty: bool,
    last_save: Instant,
}

impl Default for State {
    fn default() -> Self {
        State {
            root: None,
            index: None,
            watch: None,
            dirty: false,
            last_save: Instant::now(),
        }
    }
}

#[derive(Clone)]
pub struct IndexHost {
    state: Arc<Mutex<State>>,
}

fn empty_status() -> IndexStatus {
    IndexStatus {
        state: "idle",
        rev: 0,
        notes: 0,
        links: 0,
        root: None,
        built_at: 0,
    }
}

fn rel_of(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn is_markdown(rel: &str) -> bool {
    let lower = rel.to_lowercase();
    lower.ends_with(".md") || lower.ends_with(".markdown") || lower.ends_with(".mdx")
}

impl IndexHost {
    /// 把阻塞活挪到阻塞线程池。
    ///
    /// Tauri 的同步命令跑在主线程上——索引构建要一秒，主线程等一秒就是窗口卡一秒。
    /// 命令一律 async，再用这里切到 `spawn_blocking`；`IndexHost` 是 Arc，克隆一份即可。
    pub async fn run<T, F>(&self, work: F) -> Result<T>
    where
        F: FnOnce(IndexHost) -> Result<T> + Send + 'static,
        T: Send + 'static,
    {
        let host = self.clone();
        tauri::async_runtime::spawn_blocking(move || work(host))
            .await
            .map_err(|err| AppError::new("index.busy", err.to_string()))?
    }

    pub fn new() -> Self {
        IndexHost {
            state: Arc::new(Mutex::new(State::default())),
        }
    }

    pub fn status(&self) -> IndexStatus {
        let Ok(state) = self.state.lock() else {
            return empty_status();
        };
        match &state.index {
            Some(index) => index.status("ready"),
            None => empty_status(),
        }
    }

    pub fn root(&self) -> Option<PathBuf> {
        self.state.lock().ok().and_then(|state| state.root.clone())
    }

    /// 打开（或切换）库：先停旧监听，再读缓存/重建，最后挂新监听。
    pub fn open(&self, app: &AppHandle, root: &Path) -> Result<IndexStatus> {
        let index = Index::open(root)?;

        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::new("index.busy", "state poisoned"))?;

        if let Some(mut old) = guard.watch.take() {
            old.stop();
        }
        guard.root = Some(root.to_path_buf());
        guard.dirty = false;
        guard.last_save = Instant::now();
        guard.index = Some(index);

        let status = guard
            .index
            .as_ref()
            .map(|index| index.status("ready"))
            .unwrap_or_else(empty_status);
        drop(guard);

        self.start_watch(app, root);
        emit(app, &status, Vec::new());
        Ok(status)
    }

    pub fn rebuild(&self, app: &AppHandle, root: &Path) -> Result<IndexStatus> {
        let index = Index::build(root)?;
        let _ = index.save();

        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::new("index.busy", "state poisoned"))?;
        guard.root = Some(root.to_path_buf());
        guard.dirty = false;
        guard.last_save = Instant::now();
        guard.index = Some(index);
        let status = guard
            .index
            .as_ref()
            .map(|index| index.status("ready"))
            .unwrap_or_else(empty_status);
        drop(guard);

        emit(app, &status, Vec::new());
        Ok(status)
    }

    pub fn close(&self) {
        if let Ok(mut guard) = self.state.lock() {
            if let Some(mut watch) = guard.watch.take() {
                watch.stop();
            }
            guard.root = None;
            guard.index = None;
            guard.dirty = false;
        }
    }

    /// 只读访问。库里还没打开时返回 `index.not_open`，前端据此提示重开库。
    pub fn read<T>(&self, run: impl FnOnce(&Index) -> T) -> Result<T> {
        let guard = self
            .state
            .lock()
            .map_err(|_| AppError::new("index.busy", "state poisoned"))?;
        let index = guard
            .index
            .as_ref()
            .ok_or_else(|| AppError::new("index.not_open", "no vault is indexed"))?;
        Ok(run(index))
    }

    pub fn write<T>(&self, run: impl FnOnce(&mut Index) -> Result<T>) -> Result<T> {
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::new("index.busy", "state poisoned"))?;
        let index = guard
            .index
            .as_mut()
            .ok_or_else(|| AppError::new("index.not_open", "no vault is indexed"))?;
        let value = run(index)?;
        guard.dirty = true;
        Ok(value)
    }

    /// 定期对账 + 落盘。由 `lib.rs` 的后台线程每 30 秒调一次。
    pub fn tick(&self, app: &AppHandle) {
        let root = match self.root() {
            Some(root) => root,
            None => return,
        };

        let mut changed: Vec<String> = Vec::new();
        let mut status = empty_status();
        let mut should_save = false;

        if let Ok(mut guard) = self.state.lock() {
            let state = &mut *guard;
            if let Some(index) = state.index.as_mut() {
                if let Ok(paths) = index.sync(&root) {
                    changed = paths;
                }
                state.dirty |= !changed.is_empty();
                if state.dirty && state.last_save.elapsed() >= SAVE_EVERY {
                    should_save = true;
                }
                status = index.status("ready");
            }
        }

        if should_save {
            let saved = self
                .state
                .lock()
                .ok()
                .and_then(|guard| guard.index.as_ref().map(|index| index.save()));
            if saved.is_some_and(|result| result.is_ok()) {
                if let Ok(mut guard) = self.state.lock() {
                    guard.dirty = false;
                    guard.last_save = Instant::now();
                }
            }
        }

        if !changed.is_empty() {
            emit(app, &status, changed);
        }
    }

    fn start_watch(&self, app: &AppHandle, root: &Path) {
        let handle = app.clone();
        let host = self.clone();
        let watched = root.to_path_buf();

        let result = talc_watch::start(root, move |batch| {
            host.apply_batch(&handle, &watched, batch);
        });
        if let Ok(watch) = result {
            if let Ok(mut guard) = self.state.lock() {
                guard.watch = Some(watch);
            }
        }
    }

    fn apply_batch(&self, app: &AppHandle, root: &Path, batch: Batch) {
        let mut changed: Vec<String> = Vec::new();
        let mut status = empty_status();
        let mut touched = false;

        if let Ok(mut guard) = self.state.lock() {
            let state = &mut *guard;
            let Some(index) = state.index.as_mut() else {
                return;
            };

            if batch.rescan {
                // 监听自己承认漏了事件：全量重建，别猜
                if let Ok(fresh) = Index::build(root) {
                    *index = fresh;
                    // 全量重建后路径可能整体变过：不列清单，让前端整体刷新
                    touched = true;
                }
            } else {
                for path in &batch.paths {
                    let rel = rel_of(root, path);
                    if rel.is_empty() {
                        continue;
                    }
                    if !is_markdown(&rel) {
                        // 附件变动只影响 `![[图.png]]` 的解析：走一次轻量对账
                        if let Ok(paths) = index.sync(root) {
                            touched |= !paths.is_empty();
                            changed.extend(paths);
                        }
                        continue;
                    }
                    if path.exists() {
                        if index.upsert(root, &rel).unwrap_or(false) {
                            changed.push(rel);
                            touched = true;
                        }
                    } else if index.remove(&rel) {
                        changed.push(rel);
                        touched = true;
                    }
                }
            }

            state.dirty |= touched;
            status = index.status("ready");
        }

        if touched {
            changed.sort();
            changed.dedup();
            emit(app, &status, changed);
        }
    }
}

impl Default for IndexHost {
    fn default() -> Self {
        IndexHost::new()
    }
}

fn emit(app: &AppHandle, status: &IndexStatus, changed: Vec<String>) {
    let event = IndexEvent {
        rev: status.rev,
        changed,
        state: status.state,
    };
    let _ = app.emit("notes://index", event);
}
