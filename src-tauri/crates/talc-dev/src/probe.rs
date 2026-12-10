//! 地址解析与端口探测：判断「服务器到底起没起来」。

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
