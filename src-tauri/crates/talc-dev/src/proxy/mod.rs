//! 预览转发端口：把站点接到本地一个端口上，顺手记住「最后一次导航到哪一页」。
//!
//! 为什么需要它：预览是跨源 iframe，`location.href` 与 `location.reload()` 都会
//! 被 SecurityError 拦掉——应用根本不知道用户点进了哪篇文章，「重新加载」也就
//! 只能回到它唯一知道的地址（站点根）。让 iframe 指向自己的转发端口之后，
//! 请求路径在代理这一层就看得见，重载有地址可回。
//!
//! 记住路径有两条路，互为兜底：
//! 1. **页面自报**（`page` 模块）：HTML 里注入一段脚本，地址一变就报回来。
//!    与站点用什么路由无关——PJAX、SPA、整页跳转都一样。
//! 2. **请求头判断**：注入不进去（压缩、CSP、非 HTML）时，退回看文档导航头。
//!
//! 其余请求只做字节转发：读完请求头就把两条 TCP 接起来双向搬运。
//! chunked、SSE、WebSocket 升级因此天然可用；代价是每个请求独占一条连接
//! （强制 `Connection: close`），本地预览不值得为复用连接去解析响应。

use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;

use talc_core::{codes, AppError, Result};

mod page;

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests;

/// 请求头上限。超过就当这不是 HTTP 直接断开，别把内存交给对端决定。
const HEAD_LIMIT: usize = 64 * 1024;

struct Inner {
    /// 站点开发服务器的 `host:port`。换服务器时原地改，端口与监听线程都不动。
    upstream: Mutex<String>,
    /// 最后一次「页面导航」的路径（含查询串）。
    last: Mutex<String>,
}

impl Inner {
    fn upstream_addr(&self) -> String {
        match self.upstream.lock() {
            Ok(guard) => guard.clone(),
            Err(poisoned) => poisoned.into_inner().clone(),
        }
    }

    fn retarget(&self, addr: &str) {
        if let Ok(mut guard) = self.upstream.lock() {
            guard.clone_from(&addr.to_string());
        }
    }

    fn remember(&self, path: String) {
        if let Ok(mut guard) = self.last.lock() {
            *guard = path;
        }
    }

    fn last_path(&self) -> String {
        match self.last.lock() {
            Ok(guard) => guard.clone(),
            Err(poisoned) => poisoned.into_inner().clone(),
        }
    }
}

/// 一个转发端口。`base` 是 iframe 该用的地址。
pub struct Proxy {
    base: String,
    inner: Arc<Inner>,
}

impl Proxy {
    /// iframe 的 `src`：`http://127.0.0.1:<端口>`，没有结尾斜杠。
    pub fn base(&self) -> &str {
        &self.base
    }

    pub fn last_path(&self) -> String {
        self.inner.last_path()
    }

    fn spawn(upstream: String) -> Result<Self> {
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .map_err(|err| AppError::io(codes::DEV_PROXY_FAILED, &err))?;
        let port = listener
            .local_addr()
            .map_err(|err| AppError::io(codes::DEV_PROXY_FAILED, &err))?
            .port();

        let inner = Arc::new(Inner {
            upstream: Mutex::new(upstream),
            last: Mutex::new("/".to_string()),
        });
        let shared = Arc::clone(&inner);
        thread::Builder::new()
            .name("talc-preview".to_string())
            .spawn(move || {
                for stream in listener.incoming().flatten() {
                    let state = Arc::clone(&shared);
                    // 一条连接一个线程：本地预览并发不过几十，够用且没有运行时依赖
                    let _ = thread::Builder::new()
                        .name("talc-preview-conn".to_string())
                        .spawn(move || {
                            let _ = serve(stream, &state);
                        });
                }
            })
            .map_err(|err| AppError::io(codes::DEV_PROXY_FAILED, &err))?;

        Ok(Self {
            base: format!("http://127.0.0.1:{port}"),
            inner,
        })
    }
}

/// 全局只留一个转发端口：三个模式共用同一个站点，换服务器时只改上游。
static REGISTRY: Mutex<Option<Proxy>> = Mutex::new(None);

/// 确保有一个指向 `upstream` 的转发端口，返回 iframe 该用的地址。
///
/// 上游换了（开发服务器重启、换端口）也只改指向，端口不变——iframe 不用重建，
/// 用户手里那一页也就不会被顺手刷掉。
pub fn ensure(upstream: &str) -> Result<String> {
    let addr = upstream_addr(upstream)?;
    let mut slot = REGISTRY
        .lock()
        .map_err(|_| AppError::new(codes::DEV_PROXY_FAILED, "proxy registry poisoned"))?;

    if let Some(proxy) = slot.as_ref() {
        proxy.inner.retarget(&addr);
        return Ok(proxy.base.clone());
    }

    let proxy = Proxy::spawn(addr)?;
    let base = proxy.base.clone();
    *slot = Some(proxy);
    Ok(base)
}

/// 代理记住的最后一个页面路径。没导航过就是根。
pub fn last_path() -> String {
    match REGISTRY.lock() {
        Ok(slot) => slot
            .as_ref()
            .map(Proxy::last_path)
            .unwrap_or_else(|| "/".to_string()),
        Err(poisoned) => poisoned
            .into_inner()
            .as_ref()
            .map(Proxy::last_path)
            .unwrap_or_else(|| "/".to_string()),
    }
}

/// 把 `http://host:port/whatever` 收成 `host:port`。没有端口就没法转发。
fn upstream_addr(url: &str) -> Result<String> {
    let trimmed = url.trim();
    let rest = trimmed.strip_prefix("http://").unwrap_or(trimmed);
    let authority = rest.split('/').next().unwrap_or_default();
    if !authority.contains(':') {
        return Err(AppError::new(
            codes::DEV_PROXY_FAILED,
            format!("no port in upstream {url}"),
        ));
    }
    Ok(authority.to_string())
}

fn serve(mut client: TcpStream, state: &Inner) -> io::Result<()> {
    let _ = client.set_nodelay(true);
    let (head, rest) = read_head(&mut client)?;
    if head.is_empty() {
        return Ok(());
    }

    let text = String::from_utf8_lossy(&head).into_owned();
    let (method, target) = request_line(&text);

    // 代理自己的接口：页面里的脚本把地址报回来。不转发给上游。
    if let Some(control) = page::control(target) {
        if let page::Control::Report(path) = &control {
            state.remember(path.clone());
        }
        client.write_all(&page::answer(&control))?;
        let _ = client.shutdown(Shutdown::Both);
        return Ok(());
    }

    if is_navigation(method, &text) {
        state.remember(target_path(target));
    }

    let upstream = state.upstream_addr();
    let mut server = TcpStream::connect(&upstream)?;
    let _ = server.set_nodelay(true);
    server.write_all(rewrite_head(&text, &upstream).as_bytes())?;
    server.write_all(&rest)?;

    // GET 的响应可能是一份要注入脚本的 HTML：交给 page 处理。
    // 升级请求（WebSocket）与带请求体的方法仍是原样双向搬运。
    if method == "GET" && !is_upgrade(&text) {
        return page::relay(&mut client, &mut server, true);
    }

    let mut from_client = client.try_clone()?;
    let mut to_server = server.try_clone()?;
    let pump = thread::spawn(move || {
        let _ = io::copy(&mut from_client, &mut to_server);
        let _ = to_server.shutdown(Shutdown::Write);
    });
    let _ = io::copy(&mut server, &mut client);
    let _ = client.shutdown(Shutdown::Both);
    let _ = pump.join();
    Ok(())
}

/// 读到 `\r\n\r\n` 为止。返回（含终止符的头部，紧跟其后的字节）。
/// 后面的字节可能是同一包里带来的请求体，必须原样转给上游。
pub(super) fn read_head(stream: &mut TcpStream) -> io::Result<(Vec<u8>, Vec<u8>)> {
    let mut buf: Vec<u8> = Vec::with_capacity(1024);
    let mut chunk = [0u8; 2048];
    loop {
        let read = stream.read(&mut chunk)?;
        if read == 0 {
            return Ok((buf, Vec::new()));
        }
        buf.extend_from_slice(&chunk[..read]);
        if let Some(end) = head_end(&buf) {
            let rest = buf.split_off(end);
            return Ok((buf, rest));
        }
        if buf.len() > HEAD_LIMIT {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "head too large"));
        }
    }
}

pub(super) fn head_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4)
        .position(|w| w == b"\r\n\r\n")
        .map(|at| at + 4)
}

fn request_line(head: &str) -> (&str, &str) {
    let line = head.split("\r\n").next().unwrap_or_default();
    let mut parts = line.split(' ');
    (
        parts.next().unwrap_or_default(),
        parts.next().unwrap_or("/"),
    )
}

/// 只有「点开一个页面」才算导航：图片、脚本、预取都会带 `text/html`，
/// 但它们不代表用户在哪一页。
///
/// 三种信号：
/// 1. `Sec-Fetch-Mode: navigate`——现代浏览器的文档导航，最准。
/// 2. `X-PJAX`——PJAX 路由（Hexo 的 anzhiyu / butterfly 主题默认开着）：
///    地址栏变了，但走的是 XHR，一个文档请求都没有。
/// 3. 老浏览器没有 `sec-fetch-*`：退回只看 `Accept: text/html`。
fn is_navigation(method: &str, head: &str) -> bool {
    if method != "GET" {
        return false;
    }
    let lower = head.to_ascii_lowercase();
    if lower.contains("\r\nsec-fetch-mode: navigate") {
        return true;
    }
    if lower.contains("\r\nx-pjax:") {
        return true;
    }
    if lower.contains("\r\nx-requested-with: xmlhttprequest")
        && lower.contains("\r\naccept: text/html")
    {
        return true;
    }
    !lower.contains("\r\nsec-fetch-mode:") && lower.contains("\r\naccept: text/html")
}

/// 代理看到的可能是 origin-form（`/posts/x`）或 absolute-form（`http://h:1/posts/x`）。
fn target_path(target: &str) -> String {
    let path = match target.find("://") {
        Some(at) => {
            let after = &target[at + 3..];
            match after.find('/') {
                Some(slash) => &after[slash..],
                None => "/",
            }
        }
        None => target,
    };
    if path.starts_with('/') {
        path.to_string()
    } else {
        "/".to_string()
    }
}

/// 改 `Host` 指向上游（开发服务器会校验），其余头原样保留。
///
/// 三处特殊处理：
/// - `Host` 换成上游，否则 Vite 这类会以「未知主机」拒掉。
/// - `Connection`：普通请求强制 `close`，否则上游会一直挂着连接，我们的搬运
///   线程就永远等不到 EOF；升级请求（WebSocket）必须原样留下 `Upgrade`。
/// - `Accept-Encoding` 换成 `identity`：压缩过的正文没法往里插脚本，
///   本地回环带宽不值钱，换未压缩的换来「任何站点都能上报路径」。
fn rewrite_head(head: &str, upstream: &str) -> String {
    let mut out = String::with_capacity(head.len() + 48);
    let mut upgrade = false;
    for line in head.split("\r\n") {
        if line.is_empty() {
            continue;
        }
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("host:") {
            out.push_str("Host: ");
            out.push_str(upstream);
            out.push_str("\r\n");
            continue;
        }
        if lower.starts_with("connection:") {
            if lower.contains("upgrade") {
                upgrade = true;
                out.push_str(line);
                out.push_str("\r\n");
            }
            continue;
        }
        if lower.starts_with("accept-encoding:") {
            continue;
        }
        out.push_str(line);
        out.push_str("\r\n");
    }
    if !upgrade {
        out.push_str("Connection: close\r\n");
    }
    out.push_str("Accept-Encoding: identity\r\n");
    out.push_str("\r\n");
    out
}

/// WebSocket 升级也是 GET：这种请求必须双向搬运，不能走响应改写那条路。
fn is_upgrade(head: &str) -> bool {
    head.to_ascii_lowercase().contains("\r\nupgrade:")
}
