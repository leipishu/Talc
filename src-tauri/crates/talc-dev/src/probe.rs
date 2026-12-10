//! 地址解析与端口探测：判断「服务器到底起没起来」。

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

/// 从一行输出里挑出 URL。
///
/// 各家的打印格式不一样（Hugo 带括号说明、Vite 带箭头），但都以
/// `http://` 开头、到空白或引号为止。`0.0.0.0` 换成 `127.0.0.1`：
/// 那是监听地址，不是能点开的地址。
pub fn url_in(line: &str) -> Option<String> {
    let start = line.find("http://").or_else(|| line.find("https://"))?;
    let rest = &line[start..];

    let end = rest
        .find(|ch: char| ch.is_whitespace() || matches!(ch, '"' | '\'' | ')' | '>' | ','))
        .unwrap_or(rest.len());
    let raw = rest[..end].trim_end_matches(['.', ';', ':']);
    if raw.len() <= "http://".len() {
        return None;
    }
    Some(raw.replace("0.0.0.0", "127.0.0.1"))
}

/// 端口能不能连上。用来兜底：有些服务器不打印 URL。
pub fn reachable(port: u16) -> bool {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&address, Duration::from_millis(250)).is_ok()
}

/// 站点禁止被嵌入时的响应头。iframe 里会是一片空白，用户看不出来为什么。
pub fn blocked_by_headers(response: &str) -> bool {
    let lower = response.to_ascii_lowercase();
    if lower.contains("x-frame-options: deny") || lower.contains("x-frame-options: sameorigin") {
        return true;
    }
    lower.contains("frame-ancestors 'none'") || lower.contains("frame-ancestors 'self'")
}

/// 对开发服务器发一个 HEAD，看它允不允许被框。
///
/// 只连 127.0.0.1：这是本地服务器，不走 TLS 也不需要 DNS。
/// 连不上就当「没禁止」——真的连不上时页面本身也是空白的，另有状态提示。
pub fn frame_blocked(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("http://") else {
        return false;
    };
    let authority = rest.split('/').next().unwrap_or(rest);
    let (_, port) = match authority.rsplit_once(':') {
        Some((_, port)) => (authority, port.parse::<u16>().ok()),
        None => (authority, None),
    };
    let port = port.unwrap_or(80);

    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(300)) else {
        return false;
    };

    let request = format!("HEAD / HTTP/1.1\r\nHost: {authority}\r\nConnection: close\r\n\r\n");
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }

    let mut buffer = String::new();
    let _ = stream.take(8192).read_to_string(&mut buffer);
    blocked_by_headers(&buffer)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn detects_framing_headers() {
        assert!(blocked_by_headers(
            "HTTP/1.1 200 OK\r\nX-Frame-Options: DENY\r\n"
        ));
        assert!(blocked_by_headers(
            "HTTP/1.1 200 OK\r\nContent-Security-Policy: frame-ancestors 'none'\r\n"
        ));
        assert!(!blocked_by_headers(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n"
        ));
    }
}
