//! 后台任务：跑一条外部命令，报进度，能取消。
//!
//! 存在的理由很具体：`git clone` 一个主题要几十秒，同步跑会把界面卡成「未响应」。
//! 这里把命令丢到自己的线程，按行读输出、从 `git` 的进度里抠百分比，
//! 通过回调把状态交给命令层（它再转成 Tauri 事件）。
//!
//! 三条必须守住的：
//! 1. **管道要抽干**。git 的进度写在 stderr，不读就会把管道写满、进程卡死。
//! 2. **能取消**。网络差的时候用户有权退出，取消要杀整棵进程树。
//! 3. **节流**。`git` 每 1% 打一行，全转成事件会把前端淹掉。

mod process;

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::Child;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Serialize;
use talc_core::Result;
use ts_rs::TS;

/// 进度至少跨这么多才发一次事件。
const STEP: u8 = 5;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum JobState {
    Running,
    Done,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct JobEvent {
    pub id: u32,
    pub state: JobState,
    /// 0–100，命令不报进度时为 `None`。
    pub percent: Option<u8>,
    /// 失败时的最后一行输出。
    pub message: Option<String>,
}

/// 要跑什么。
pub struct Spec {
    pub program: String,
    pub args: Vec<String>,
    pub cwd: PathBuf,
}

pub type OnEvent = Arc<dyn Fn(JobEvent) + Send + Sync>;

struct Entry {
    state: JobState,
    percent: Option<u8>,
    pid: Option<u32>,
    cancelled: bool,
    /// 最后一行非空输出，失败时给用户看
    tail: Option<String>,
}

static REGISTRY: OnceLock<Mutex<HashMap<u32, Arc<Mutex<Entry>>>>> = OnceLock::new();
static NEXT_ID: AtomicU32 = AtomicU32::new(1);

fn registry() -> &'static Mutex<HashMap<u32, Arc<Mutex<Entry>>>> {
    REGISTRY.get_or_init(|| Mutex::new(HashMap::new()))
}

fn emit(on_event: &OnEvent, id: u32, entry: &Arc<Mutex<Entry>>) {
    let Ok(guard) = entry.lock() else {
        return;
    };
    on_event(JobEvent {
        id,
        state: guard.state,
        percent: guard.percent,
        message: guard.tail.clone(),
    });
}

/// `Receiving objects:  42% (…)` → 42。
pub fn percent_of(line: &str) -> Option<u8> {
    let at = line.find('%')?;
    let digits: String = line[..at]
        .chars()
        .rev()
        .take_while(|ch| ch.is_ascii_digit())
        .collect();
    if digits.is_empty() {
        return None;
    }
    let value: u32 = digits.chars().rev().collect::<String>().parse().ok()?;
    u8::try_from(value.min(100)).ok()
}

/// 一行里可能夹着 `\r`（git 的进度是用回车刷新的），拆开逐段处理。
pub fn segments(text: &str) -> impl Iterator<Item = &str> {
    text.split(['\r', '\n'])
        .filter(|part| !part.trim().is_empty())
}

/// 抽干一路输出。`track` 为真时顺便报进度（git 的进度在 stderr）。
///
/// **必须按 `\r` 切**：git 的进度是「回车刷新同一行」，不是一行一条。
/// 用 `lines()` 会等到整段结束才吐出一整行，表现就是「进度从 0 直接跳到 100」。
fn pump<R: Read + Send + 'static>(
    reader: R,
    id: u32,
    entry: Arc<Mutex<Entry>>,
    on_event: OnEvent,
    track: bool,
) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(reader);
        let mut chunk = Vec::new();

        loop {
            chunk.clear();
            match reader.read_until(b'\r', &mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }

            let text = String::from_utf8_lossy(&chunk).to_string();
            for line in segments(&text) {
                let Ok(mut guard) = entry.lock() else {
                    return;
                };
                guard.tail = Some(line.trim().to_string());
                let next = track.then(|| percent_of(line)).flatten();
                let changed = match (next, guard.percent) {
                    (Some(value), Some(previous)) => {
                        value >= previous.saturating_add(STEP) || value == 100
                    }
                    (Some(_), None) => true,
                    _ => false,
                };
                if let Some(value) = next {
                    guard.percent = Some(value.max(guard.percent.unwrap_or(0)));
                }
                drop(guard);
                if changed {
                    emit(&on_event, id, &entry);
                }
            }
        }
    });
}

fn watch(mut child: Child, id: u32, entry: Arc<Mutex<Entry>>, on_event: OnEvent) {
    std::thread::spawn(move || {
        let code = child.wait().ok().and_then(|status| status.code());
        let Ok(mut guard) = entry.lock() else {
            return;
        };
        guard.state = if guard.cancelled {
            JobState::Cancelled
        } else if code == Some(0) {
            guard.percent = Some(100);
            JobState::Done
        } else {
            JobState::Failed
        };
        guard.pid = None;
        drop(guard);
        emit(&on_event, id, &entry);
    });
}

/// 起一个任务，返回 id。
pub fn start(spec: Spec, on_event: OnEvent) -> Result<u32> {
    let mut child = process::spawn(&spec)?;
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let entry = Arc::new(Mutex::new(Entry {
        state: JobState::Running,
        percent: None,
        pid: Some(child.id()),
        cancelled: false,
        tail: None,
    }));

    if let Ok(mut guard) = registry().lock() {
        guard.insert(id, Arc::clone(&entry));
    }

    if let Some(err) = child.stderr.take() {
        pump(err, id, Arc::clone(&entry), Arc::clone(&on_event), true);
    }
    if let Some(out) = child.stdout.take() {
        pump(out, id, Arc::clone(&entry), Arc::clone(&on_event), false);
    }
    watch(child, id, Arc::clone(&entry), Arc::clone(&on_event));
    emit(&on_event, id, &entry);
    Ok(id)
}

/// 取消：杀进程树，状态落成 `Cancelled`。
pub fn cancel(id: u32) -> bool {
    let Some(entry) = registry()
        .lock()
        .ok()
        .and_then(|guard| guard.get(&id).cloned())
    else {
        return false;
    };
    let Ok(mut guard) = entry.lock() else {
        return false;
    };
    guard.cancelled = true;
    let pid = guard.pid.take();
    drop(guard);
    if let Some(pid) = pid {
        process::kill_tree(pid);
    }
    true
}

/// 退出前把所有任务收掉。
///
/// 不做这一步，`git clone` 会变成孤儿进程继续往仓库里写：下次启动时它可能还占着
/// 文件句柄，删主题就会「文件写不进去」，装了一半的目录也删不掉。
pub fn cancel_all() {
    let ids: Vec<u32> = registry()
        .lock()
        .map(|guard| guard.keys().copied().collect())
        .unwrap_or_default();
    for id in ids {
        cancel(id);
    }
}
