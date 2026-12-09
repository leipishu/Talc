//! 从资源管理器双击 `.md` 进来的那一批路径。
//!
//! 两条入口共用同一个队列：
//!  - 冷启动：命令行参数里带着文件路径，进程刚起来，前端还没挂监听。
//!  - 已在运行：第二次启动被单实例插件拦下，参数转交过来（Windows），
//!    或者系统发来 `Opened` 事件（macOS）。
//!
//! 冷启动只排队、不推事件——那会儿没人接；前端画完第一帧来 `take_open_files`
//! 取走。运行中则排队 + 推事件，前端当场打开。

use std::path::Path;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Emitter, Manager};

/// 事件名。前端在 `src/app/externalOpen.ts` 里监听同一个字符串。
pub const EVENT: &str = "talc://open-files";

/// 待打开的路径。`Arc<Mutex<_>>` 而不是通道：前端只在启动时取一次，
/// 取完就空，不需要背压也不需要保序之外的东西。
#[derive(Clone, Default)]
pub struct OpenQueue(Arc<Mutex<Vec<String>>>);

impl OpenQueue {
    pub fn push(&self, paths: Vec<String>) {
        if paths.is_empty() {
            return;
        }
        if let Ok(mut queue) = self.0.lock() {
            queue.extend(paths);
        }
    }

    pub fn take(&self) -> Vec<String> {
        match self.0.lock() {
            Ok(mut queue) => std::mem::take(&mut *queue),
            // 锁中毒说明另一条线程 panic 了；这时候给空列表比给半份列表安全
            Err(_) => Vec::new(),
        }
    }
}

/// 只留下 Markdown。命令行里还会有 `--flag`、URL、安装器塞的参数，
/// 一律不认；判断放在这里，前端就不用再过滤一遍。
pub fn markdown_paths<I: IntoIterator<Item = String>>(args: I) -> Vec<String> {
    args.into_iter()
        .filter(|arg| is_markdown(Path::new(arg)))
        .collect()
}

fn is_markdown(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.to_ascii_lowercase())
            .as_deref(),
        Some("md" | "markdown")
    )
}

/// 运行中收到路径：入队并通知前端。
pub fn deliver(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    app.state::<OpenQueue>().push(paths.clone());
    let _ = app.emit(EVENT, paths);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_markdown() {
        let args = [
            "--flag".to_string(),
            "C:\\notes\\a.md".to_string(),
            "C:\\notes\\b.MARKDOWN".to_string(),
            "C:\\notes\\c.txt".to_string(),
            "https://example.com".to_string(),
        ];
        let kept = markdown_paths(args);
        assert_eq!(kept.len(), 2);
    }

    #[test]
    fn queue_drains_once() {
        let queue = OpenQueue::default();
        queue.push(vec!["a.md".into()]);
        assert_eq!(queue.take(), vec!["a.md".to_string()]);
        assert!(queue.take().is_empty());
    }
}
