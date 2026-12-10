//! 响应侧：往 HTML 里塞一段脚本，让页面自己把地址报回来。
//!
//! 为什么不能只靠请求头判断「用户在翻页」：PJAX、SPA 路由、预渲染、局部刷新
//! 各发各的请求，头部组合无穷无尽，猜一种就漏一种。脚本跑在页面自己的上下文里，
//! `location` 就是真相：一有变化就 `fetch` 回代理（同源，不跨域），于是
//! 与站点用什么路由无关。
//!
//! 只在「200 + text/html + 未压缩」时改写；其余一律原样透传。注入失败最多退回
//! 请求头判断，不会把页面弄坏——预览坏掉比记住路径失败严重得多。

use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpStream};

use super::read_head;

/// 页面里挂的脚本：地址一变就报一次，顺手补一个定时兜底。
///
/// 挂在 `history` 上而不是某个路由库的事件上：PJAX 用 pushState、SPA 也用
/// pushState、普通跳转会整页重载（脚本重跑）——三条路都覆盖。
const SCRIPT: &str = concat!(
    "(function(){",
    r#"var last="";function send(){var p=location.pathname+location.search;"#,
    r#"if(p===last)return;last=p;"#,
    r#"try{fetch("/__talc/path?p="+encodeURIComponent(p),{cache:"no-store"}).catch(function(){})}catch(e){}}"#,
    "send();",
    r#"addEventListener("popstate",send);addEventListener("hashchange",send);"#,
    r#"["pushState","replaceState"].forEach(function(n){var o=history[n];"#,
    r#"history[n]=function(){var r=o.apply(this,arguments);setTimeout(send,0);return r}});"#,
    "setInterval(send,800)})();",
);

/// 注入的标签：走外链而不是内联，站点若开了 `script-src 'self'` 也不会被拦。
const TAG: &str = r#"<script src="/__talc/path.js" async></script>"#;

const SCRIPT_PATH: &str = "/__talc/path.js";
const REPORT_PATH: &str = "/__talc/path?p=";

/// 代理自己的两个接口：脚本本身、以及脚本报回来的地址。
pub(super) enum Control {
    Script,
    Report(String),
}

/// 命中代理接口就返回该做什么；普通请求返回 `None`，照常转发。
pub(super) fn control(target: &str) -> Option<Control> {
    if target == SCRIPT_PATH {
        return Some(Control::Script);
    }
    let encoded = target.strip_prefix(REPORT_PATH)?;
    let path = decode(encoded);
    // 只收本站路径，别让一条乱报文把记录写成外部地址
    if !path.starts_with('/') || path.len() > 2048 {
        return None;
    }
    Some(Control::Report(path))
}

pub(super) fn answer(control: &Control) -> Vec<u8> {
    match control {
        Control::Script => {
            let body = SCRIPT;
            let mut out = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/javascript; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            out.push_str(body);
            out.into_bytes()
        }
        Control::Report(_) => b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n".to_vec(),
    }
}

/// 转发一次响应。`inject` 为假（HEAD、POST 等）时只做原样搬运。
pub(super) fn relay(
    client: &mut TcpStream,
    server: &mut TcpStream,
    inject: bool,
) -> io::Result<()> {
    let (head, rest) = read_head(server)?;
    if head.is_empty() {
        let _ = client.shutdown(Shutdown::Both);
        return Ok(());
    }

    let text = String::from_utf8_lossy(&head).into_owned();
    let lower = text.to_ascii_lowercase();
    if !inject || !rewritable(&lower) {
        client.write_all(&head)?;
        client.write_all(&rest)?;
        return pipe(server, client);
    }

    let body = read_body(server, &lower, &rest)?;
    let page = inject_tag(&body);
    client.write_all(rebuild_head(&text, page.len()).as_bytes())?;
    client.write_all(&page)?;
    let _ = client.shutdown(Shutdown::Both);
    Ok(())
}

fn rewritable(head: &str) -> bool {
    let ok = head.starts_with("http/1.1 200") || head.starts_with("http/1.0 200");
    ok && head.contains("\r\ncontent-type: text/html") && !head.contains("\r\ncontent-encoding:")
}

fn pipe(server: &mut TcpStream, client: &mut TcpStream) -> io::Result<()> {
    let mut buf = [0u8; 8192];
    loop {
        let read = server.read(&mut buf)?;
        if read == 0 {
            break;
        }
        client.write_all(&buf[..read])?;
    }
    let _ = client.shutdown(Shutdown::Both);
    Ok(())
}

/// 把脚本插到 `</body>` 前面（没有就插在 `</html>` 前，再没有就追加）。
pub(super) fn inject_tag(body: &[u8]) -> Vec<u8> {
    let lower = body.to_ascii_lowercase();
    let at = find_last(&lower, b"</body>")
        .or_else(|| find_last(&lower, b"</html>"))
        .unwrap_or(body.len());
    let mut out = Vec::with_capacity(body.len() + TAG.len());
    out.extend_from_slice(&body[..at]);
    out.extend_from_slice(TAG.as_bytes());
    out.extend_from_slice(&body[at..]);
    out
}

/// 重写响应头：长度按注入后的正文算，`Transfer-Encoding` 与旧长度都要去掉。
pub(super) fn rebuild_head(head: &str, len: usize) -> String {
    let mut out = String::with_capacity(head.len() + 64);
    for (index, line) in head.split("\r\n").enumerate() {
        if line.is_empty() {
            continue;
        }
        if index > 0 {
            let lower = line.to_ascii_lowercase();
            if lower.starts_with("content-length:")
                || lower.starts_with("transfer-encoding:")
                || lower.starts_with("connection:")
            {
                continue;
            }
        }
        out.push_str(line);
        out.push_str("\r\n");
    }
    out.push_str(&format!(
        "Content-Length: {len}\r\nConnection: close\r\n\r\n"
    ));
    out
}

fn read_body(server: &mut TcpStream, head: &str, rest: &[u8]) -> io::Result<Vec<u8>> {
    if head.contains("\r\ntransfer-encoding: chunked") {
        return read_chunked(server, rest);
    }
    match content_length(head) {
        Some(len) => read_exact_len(server, rest, len),
        None => {
            let mut buf = rest.to_vec();
            server.read_to_end(&mut buf)?;
            Ok(buf)
        }
    }
}

fn content_length(head: &str) -> Option<usize> {
    let at = head.find("\r\ncontent-length:")? + "\r\ncontent-length:".len();
    let rest = &head[at..];
    let end = rest.find("\r\n").unwrap_or(rest.len());
    rest[..end].trim().parse().ok()
}

fn read_exact_len(server: &mut TcpStream, rest: &[u8], len: usize) -> io::Result<Vec<u8>> {
    let mut buf = Vec::with_capacity(len.max(rest.len()));
    buf.extend_from_slice(rest);
    let mut chunk = [0u8; 8192];
    while buf.len() < len {
        let want = (len - buf.len()).min(chunk.len());
        let read = server.read(&mut chunk[..want])?;
        if read == 0 {
            break;
        }
        buf.extend_from_slice(&chunk[..read]);
    }
    buf.truncate(len.min(buf.len()));
    Ok(buf)
}

/// 逐块解析 chunked：读到终止块就停，不等连接关闭（keep-alive 下也安全）。
fn read_chunked(server: &mut TcpStream, rest: &[u8]) -> io::Result<Vec<u8>> {
    let mut raw = rest.to_vec();
    let mut out = Vec::new();
    let mut at = 0usize;
    loop {
        let Some(line_end) = find(&raw, at, b"\r\n") else {
            if !refill(server, &mut raw)? {
                return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "chunk size"));
            }
            continue;
        };
        let size_text = String::from_utf8_lossy(&raw[at..line_end]);
        let digits = size_text
            .split(';')
            .next()
            .unwrap_or_default()
            .trim()
            .to_string();
        let size = usize::from_str_radix(&digits, 16)
            .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "chunk size"))?;
        let body_at = line_end + 2;
        if size == 0 {
            return Ok(out);
        }
        while raw.len() < body_at + size + 2 {
            if !refill(server, &mut raw)? {
                return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "chunk body"));
            }
        }
        out.extend_from_slice(&raw[body_at..body_at + size]);
        at = body_at + size + 2;
    }
}

fn refill(server: &mut TcpStream, buf: &mut Vec<u8>) -> io::Result<bool> {
    let mut chunk = [0u8; 8192];
    let read = server.read(&mut chunk)?;
    if read == 0 {
        return Ok(false);
    }
    buf.extend_from_slice(&chunk[..read]);
    Ok(true)
}

fn find(buf: &[u8], from: usize, needle: &[u8]) -> Option<usize> {
    if from >= buf.len() {
        return None;
    }
    buf[from..]
        .windows(needle.len())
        .position(|window| window == needle)
        .map(|at| at + from)
}

fn find_last(buf: &[u8], needle: &[u8]) -> Option<usize> {
    buf.windows(needle.len())
        .rposition(|window| window == needle)
}

fn decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        if bytes[at] == b'%' && at + 2 < bytes.len() {
            if let (Some(high), Some(low)) = (hex(bytes[at + 1]), hex(bytes[at + 2])) {
                out.push(high * 16 + low);
                at += 3;
                continue;
            }
        }
        out.push(bytes[at]);
        at += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}
