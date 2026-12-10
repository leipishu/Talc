//! 起停一个开发服务器：进程、管道、状态、日志。
//!
//! 这一层不认识任何框架——「跑哪条命令」由调用方给（`talc-site::dev_command`）。
//! 这样换一个站点生成器只改上层，进程管理一行都不用动。
//!
//! 三件容易做错的事写在这里：
//! 1. **管道必须持续抽干**。子进程写满 stdout 缓冲区会阻塞，表现是「服务器起了但页面打不开」。
//! 2. **同一时间只留一个服务器**。启动前先停掉上一个，避免端口互相踩。
//! 3. **杀进程树**。`npm run dev` 会 fork 出 node，只杀父进程会留下孤儿。

mod probe;
mod process;
pub mod proxy;

pub use probe::{blocked_by_headers, frame_blocked, reachable, strip_ansi, url_in};

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde::Serialize;
use talc_core::Result;
use ts_rs::TS;

const MAX_LOG: usize = 500;
/// 等不到 URL 时的兜底探测：先等这么久，再开始连端口。
const PROBE_AFTER: Duration = Duration::from_secs(8);
const PROBE_GIVE_UP: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum DevState {
    Stopped,
    Starting,
    Running,
    Failed,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DevStatus {
    pub state: DevState,
    /// 服务器自己打印的地址；兜底探测时是 `http://127.0.0.1:<port>/`。
    pub url: Option<String>,
    pub pid: Option<u32>,
    pub port: u16,
}

/// 状态变化时回调一次。命令层用它发 Tauri 事件，crate 本身不认识 tauri。
pub type OnChange = Arc<dyn Fn(DevStatus) + Send + Sync>;

struct Inner {
    root: PathBuf,
    state: DevState,
    url: Option<String>,
    pid: Option<u32>,
    port: u16,
    log: VecDeque<String>,
    /// 主动停止时置位：监视线程据此不要把退出码当成失败。
    stopping: bool,
}

static REGISTRY: OnceLock<Mutex<Option<Arc<Mutex<Inner>>>>> = OnceLock::new();

fn registry() -> &'static Mutex<Option<Arc<Mutex<Inner>>>> {
    REGISTRY.get_or_init(|| Mutex::new(None))
}

fn status_of(inner: &Inner) -> DevStatus {
    DevStatus {
        state: inner.state,
        url: inner.url.clone(),
        pid: inner.pid,
        port: inner.port,
    }
}

fn snapshot() -> Option<Arc<Mutex<Inner>>> {
    registry().lock().ok().and_then(|guard| guard.clone())
}

fn idle(port: u16) -> DevStatus {
    DevStatus {
        state: DevState::Stopped,
        url: None,
        pid: None,
        port,
    }
}

/// 当前状态。没有服务器时给 `Stopped`。
pub fn status(root: &Path) -> DevStatus {
    let Some(inner) = snapshot() else {
        return idle(0);
    };
    let Ok(guard) = inner.lock() else {
        return idle(0);
    };
    if guard.root != root {
        return idle(guard.port);
    }
    status_of(&guard)
}

/// 最近 500 行日志，按时间顺序。
pub fn log(root: &Path) -> Vec<String> {
    let Some(inner) = snapshot() else {
        return Vec::new();
    };
    let Ok(guard) = inner.lock() else {
        return Vec::new();
    };
    if guard.root != root {
        return Vec::new();
    }
    guard.log.iter().cloned().collect()
}

fn push_line(inner: &mut Inner, line: &str) {
    if inner.log.len() >= MAX_LOG {
        inner.log.pop_front();
    }
    inner.log.push_back(line.to_string());
}

/// 抽干一路输出。读到 EOF 说明进程的管道关了，线程自然结束。
fn drain<R: Read + Send + 'static>(stream: R, inner: Arc<Mutex<Inner>>, on_change: OnChange) {
    std::thread::spawn(move || {
        let reader = BufReader::new(stream);
        for line in reader.lines().map_while(|item| item.ok()) {
            let Ok(mut guard) = inner.lock() else {
                return;
            };
            push_line(&mut guard, &line);

            // 解析前先剥掉控制字符：Hexo 的 URL 外面裹着下划线的转义
            let found = if guard.url.is_none() {
                url_in(&strip_ansi(&line))
            } else {
                None
            };
            let Some(url) = found else {
                continue;
            };
            guard.url = Some(url);
            guard.state = DevState::Running;
            let status = status_of(&guard);
            drop(guard);
            on_change(status);
        }
    });
}

fn monitor(mut child: Child, inner: Arc<Mutex<Inner>>, on_change: OnChange) {
    std::thread::spawn(move || {
        let code = child.wait().ok().and_then(|status| status.code());
        let Ok(mut guard) = inner.lock() else {
            return;
        };
        if guard.stopping {
            // 主动停止：退出码没有意义，状态直接落定并清掉地址
            guard.state = DevState::Stopped;
            guard.url = None;
        } else {
            guard.state = if code == Some(0) {
                DevState::Stopped
            } else {
                DevState::Failed
            };
        }
        guard.pid = None;
        let status = status_of(&guard);
        drop(guard);
        on_change(status);
    });
}

/// 服务器不打印 URL 时的兜底：过一会儿直接连端口。
fn probe_port(inner: Arc<Mutex<Inner>>, on_change: OnChange, port: u16) {
    std::thread::spawn(move || {
        std::thread::sleep(PROBE_AFTER);
        let deadline = std::time::Instant::now() + PROBE_GIVE_UP;
        while std::time::Instant::now() < deadline {
            let Ok(guard) = inner.lock() else {
                return;
            };
            if guard.state != DevState::Starting {
                return;
            }
            drop(guard);

            if reachable(port) {
                let Ok(mut guard) = inner.lock() else {
                    return;
                };
                guard.url = Some(format!("http://127.0.0.1:{port}/"));
                guard.state = DevState::Running;
                let status = status_of(&guard);
                drop(guard);
                on_change(status);
                return;
            }
            std::thread::sleep(Duration::from_secs(1));
        }

        let Ok(mut guard) = inner.lock() else {
            return;
        };
        if guard.state == DevState::Starting {
            guard.state = DevState::Failed;
            let status = status_of(&guard);
            drop(guard);
            on_change(status);
        }
    });
}

/// 启动。已经有一个在跑时先停掉它——同时两个服务器只会抢端口。
pub fn start(
    root: &Path,
    program: &str,
    args: &[String],
    port: u16,
    on_change: OnChange,
) -> Result<DevStatus> {
    let _ = stop(root);

    let mut child = match process::spawn(root, program, args) {
        Ok(child) => child,
        // 起不来（命令不存在、没有权限）也要留一条输出：
        // 界面上写着「看下面的输出」，那里不能是空的。
        Err(err) => {
            let line = format!("{} — {}", command_line(program, args), err.detail);
            return Ok(fail(root, port, &line, on_change));
        }
    };
    let pid = child.id();

    let inner = Arc::new(Mutex::new(Inner {
        root: root.to_path_buf(),
        state: DevState::Starting,
        url: None,
        pid: Some(pid),
        port,
        log: VecDeque::new(),
        stopping: false,
    }));

    if let Some(out) = child.stdout.take() {
        drain(out, Arc::clone(&inner), Arc::clone(&on_change));
    }
    if let Some(err) = child.stderr.take() {
        drain(err, Arc::clone(&inner), Arc::clone(&on_change));
    }
    monitor(child, Arc::clone(&inner), Arc::clone(&on_change));
    probe_port(Arc::clone(&inner), on_change, port);

    if let Ok(mut guard) = registry().lock() {
        *guard = Some(Arc::clone(&inner));
    }

    let Ok(guard) = inner.lock() else {
        return Ok(idle(port));
    };
    Ok(status_of(&guard))
}

/// 命令行的可读形式，日志里要能看出到底想跑什么。
fn command_line(program: &str, args: &[String]) -> String {
    if args.is_empty() {
        program.to_string()
    } else {
        format!("{program} {}", args.join(" "))
    }
}

/// 起不来时也登记一条记录，把原因写进日志。
fn fail(root: &Path, port: u16, line: &str, on_change: OnChange) -> DevStatus {
    let mut log = VecDeque::new();
    log.push_back(line.to_string());

    let inner = Arc::new(Mutex::new(Inner {
        root: root.to_path_buf(),
        state: DevState::Failed,
        url: None,
        pid: None,
        port,
        log,
        stopping: false,
    }));

    if let Ok(mut guard) = registry().lock() {
        *guard = Some(Arc::clone(&inner));
    }

    let status = DevStatus {
        state: DevState::Failed,
        url: None,
        pid: None,
        port,
    };
    on_change(status.clone());
    status
}

/// 退出前收掉开发服务器，不管它属于哪个仓库。
pub fn shutdown() {
    let Some(inner) = snapshot() else {
        return;
    };
    let Ok(mut guard) = inner.lock() else {
        return;
    };
    guard.stopping = true;
    if let Some(pid) = guard.pid.take() {
        process::kill_tree(pid);
    }
}

/// 停止：杀进程树，状态回到 `Stopped`。
pub fn stop(root: &Path) -> Result<DevStatus> {
    let Some(inner) = snapshot() else {
        return Ok(idle(0));
    };

    let port = {
        let Ok(mut guard) = inner.lock() else {
            return Ok(idle(0));
        };
        if guard.root != root && guard.state == DevState::Stopped {
            return Ok(status_of(&guard));
        }
        guard.stopping = true;
        let port = guard.port;
        if let Some(pid) = guard.pid.take() {
            process::kill_tree(pid);
        }
        port
    };

    // 给监视线程一点时间收尾，再把状态落定
    std::thread::sleep(Duration::from_millis(150));
    if let Ok(mut guard) = inner.lock() {
        guard.state = DevState::Stopped;
        guard.url = None;
        guard.pid = None;
    }
    Ok(idle(port))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_url_a_server_prints() {
        assert_eq!(
            url_in("Web Server is available at http://localhost:1313/ (bind address 127.0.0.1)")
                .as_deref(),
            Some("http://localhost:1313/")
        );
        assert_eq!(
            url_in("  ➜  Local:   http://localhost:5173/").as_deref(),
            Some("http://localhost:5173/")
        );
        assert_eq!(url_in("no url here"), None);
    }

    #[test]
    fn rewrites_the_wildcard_bind_address() {
        assert_eq!(
            url_in("Server at http://0.0.0.0:8080/").as_deref(),
            Some("http://127.0.0.1:8080/")
        );
    }

    #[test]
    fn log_is_capped() {
        let mut inner = Inner {
            root: PathBuf::from("/v"),
            state: DevState::Starting,
            url: None,
            pid: None,
            port: 1313,
            log: VecDeque::new(),
            stopping: false,
        };
        for index in 0..(MAX_LOG + 20) {
            push_line(&mut inner, &format!("line {index}"));
        }
        assert_eq!(inner.log.len(), MAX_LOG);
        assert!(inner.log.front().unwrap().starts_with("line 20"));
    }
}
