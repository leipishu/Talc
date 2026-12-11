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
const STEP: u8 = 2;

/// 输出攒这么久再发一批。
const FLUSH: std::time::Duration = std::time::Duration::from_millis(80);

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
    /// 传输了多少（`1.20 MiB`）之类的即时信息。
    pub detail: Option<String>,
    /// 这一批新输出（多行用 `\n` 连接）。前端攒成一块终端内容；
    /// 按批而不是按行发，`npm install` 那种几百行输出不会把事件通道淹掉。
    pub line: Option<String>,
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
    detail: Option<String>,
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
        detail: guard.detail.clone(),
        line: None,
    });
}

/// 只发输出，不带状态：状态由 `emit` 负责，这里只把攒下的一批行送出去。
fn emit_lines(on_event: &OnEvent, id: u32, entry: &Arc<Mutex<Entry>>, batch: &str) {
    let Ok(guard) = entry.lock() else {
        return;
    };
    on_event(JobEvent {
        id,
        state: guard.state,
        percent: guard.percent,
        message: None,
        detail: None,
        line: Some(batch.to_string()),
    });
}

/// 一个阶段的进度与它的总进度区间。
///
/// git 会先「数对象」、再「压缩」、再「传输」、最后「解 delta」，
/// **每个阶段都各自走到 100%**。把任意一行的百分比直接当总进度，
/// 就会在 `Counting objects: 100%` 时跳到满格，然后一直卡在那儿——
/// 这正是「进度条一下子到底」的原因。
pub struct Progress {
    pub percent: u8,
    pub detail: Option<String>,
}

/// 阶段 → (起点, 终点)。传输占大头，因为它才是真正在下载的部分。
fn phase_of(line: &str) -> Option<(u8, u8)> {
    if line.contains("Receiving objects") {
        Some((12, 95))
    } else if line.contains("Resolving deltas") {
        Some((95, 100))
    } else if line.contains("Compressing objects") {
        Some((6, 12))
    } else if line.contains("Counting objects") || line.contains("Enumerating objects") {
        Some((0, 6))
    } else {
        None
    }
}

/// `Receiving objects:  45% (123/273), 1.20 MiB | 300.00 KiB/s`
/// → 总进度 12..95 区间里的 45%，附带 `1.20 MiB`。
pub fn progress_of(line: &str) -> Option<Progress> {
    let (low, high) = phase_of(line)?;
    let percent = percent_of(line)?;
    let span = u16::from(high - low);
    let overall = u16::from(low) + span * u16::from(percent) / 100;
    Some(Progress {
        percent: u8::try_from(overall).unwrap_or(high),
        detail: detail_of(line),
    })
}

/// 括号后面那截「传了多少」：`1.20 MiB`。
fn detail_of(line: &str) -> Option<String> {
    let head = line.split('|').next()?.trim();
    let at = head.rfind(')')?;
    let detail = head[at + 1..].trim().trim_start_matches([',', ' ']).trim();
    (!detail.is_empty()).then(|| detail.to_string())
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
        // 攒够一小批再发：`npm install` 一秒能吐几十行，一行一个事件会把通道占满
        let mut batch = String::new();
        let mut flushed = std::time::Instant::now();

        loop {
            chunk.clear();
            match reader.read_until(b'\r', &mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }

            let text = String::from_utf8_lossy(&chunk).to_string();
            for line in segments(&text) {
                if !batch.is_empty() {
                    batch.push('\n');
                }
                batch.push_str(line.trim_end());
                if flushed.elapsed() >= FLUSH {
                    emit_lines(&on_event, id, &entry, &batch);
                    batch.clear();
                    flushed = std::time::Instant::now();
                }
                let Ok(mut guard) = entry.lock() else {
                    return;
                };
                guard.tail = Some(line.trim().to_string());
                let progress = track.then(|| progress_of(line)).flatten();
                let next = progress.as_ref().map(|item| item.percent);
                // 只要「1.20 MiB」这种：`done.` 之类不是传输量
                if let Some(detail) = progress.and_then(|item| item.detail) {
                    if detail.starts_with(|ch: char| ch.is_ascii_digit()) {
                        guard.detail = Some(detail);
                    }
                }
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

        if !batch.is_empty() {
            emit_lines(&on_event, id, &entry, &batch);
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
        detail: None,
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
