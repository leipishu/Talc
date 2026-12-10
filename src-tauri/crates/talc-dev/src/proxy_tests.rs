//! 转发端口的测试：纯函数管解析与改写，一条端到端管「路径记得住」。

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use super::{ensure, is_navigation, last_path, rewrite_head, target_path, upstream_addr};

#[test]
fn upstream_addr_takes_authority() {
    assert_eq!(
        upstream_addr("http://127.0.0.1:4321/").unwrap(),
        "127.0.0.1:4321"
    );
    assert_eq!(
        upstream_addr("http://localhost:4321/blog/").unwrap(),
        "localhost:4321"
    );
    assert_eq!(upstream_addr("127.0.0.1:8080").unwrap(), "127.0.0.1:8080");
}

#[test]
fn upstream_addr_needs_port() {
    assert!(upstream_addr("http://localhost/").is_err());
}

#[test]
fn target_path_handles_both_forms() {
    assert_eq!(target_path("/posts/hello"), "/posts/hello");
    assert_eq!(target_path("/posts/hello?q=1"), "/posts/hello?q=1");
    assert_eq!(target_path("http://h:1/posts/hello"), "/posts/hello");
    assert_eq!(target_path("http://h:1"), "/");
    assert_eq!(target_path(""), "/");
}

#[test]
fn only_page_loads_count_as_navigation() {
    let navigate = "GET /posts/a HTTP/1.1\r\nSec-Fetch-Mode: navigate\r\nAccept: text/html\r\n";
    let fetch = "GET /api/a HTTP/1.1\r\nSec-Fetch-Mode: cors\r\nAccept: text/html\r\n";
    let asset = "GET /a.css HTTP/1.1\r\nAccept: text/css\r\n";
    let legacy = "GET /posts/a HTTP/1.1\r\nAccept: text/html\r\n";
    let post = "POST /posts/a HTTP/1.1\r\nSec-Fetch-Mode: navigate\r\n";
    // PJAX：地址栏变了，但一个文档请求都没有
    let pjax = "GET /archives/ HTTP/1.1\r\nX-PJAX: true\r\nX-Requested-With: XMLHttpRequest\r\n";
    let pjax_bare = "GET /archives/ HTTP/1.1\r\nX-PJAX: true\r\n";
    let xhr_json = "GET /search.xml HTTP/1.1\r\nX-Requested-With: XMLHttpRequest\r\nAccept: application/xml\r\n";

    assert!(is_navigation("GET", navigate));
    assert!(!is_navigation("GET", fetch));
    assert!(!is_navigation("GET", asset));
    assert!(is_navigation("GET", legacy));
    assert!(!is_navigation("POST", post));
    assert!(is_navigation("GET", pjax));
    assert!(is_navigation("GET", pjax_bare));
    assert!(!is_navigation("GET", xhr_json));
}

#[test]
fn rewrite_head_points_host_at_upstream_and_closes() {
    let head = "GET /posts/a HTTP/1.1\r\nHost: 127.0.0.1:1111\r\nConnection: keep-alive\r\nAccept: text/html\r\n\r\n";
    let out = rewrite_head(head, "127.0.0.1:4321");
    assert!(out.contains("Host: 127.0.0.1:4321\r\n"));
    assert!(out.contains("Connection: close\r\n"));
    assert!(!out.contains("keep-alive"));
    assert!(out.ends_with("\r\n\r\n"));
}

#[test]
fn rewrite_head_keeps_upgrade() {
    let head = "GET / HTTP/1.1\r\nHost: h\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n";
    let out = rewrite_head(head, "127.0.0.1:4321");
    assert!(out.contains("Connection: Upgrade\r\n"));
    assert!(!out.contains("Connection: close"));
}

/// 端到端：一条导航请求经过代理之后，上游拿到的是改写过的头，代理记住了路径。
#[test]
fn proxy_forwards_and_remembers_path() {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    let (tx, rx) = mpsc::channel();

    thread::spawn(move || {
        if let Ok((mut socket, _)) = listener.accept() {
            let mut buf = [0u8; 4096];
            let read = socket.read(&mut buf).unwrap_or(0);
            let _ = tx.send(String::from_utf8_lossy(&buf[..read]).into_owned());
            let _ = socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhello");
        }
    });

    let base = ensure(&format!("http://127.0.0.1:{port}")).unwrap();
    let addr = base.trim_start_matches("http://").to_string();
    let mut client = TcpStream::connect(&addr).unwrap();
    client
        .write_all(
            b"GET /posts/hello?q=1 HTTP/1.1\r\nHost: 127.0.0.1:1111\r\nAccept: text/html\r\nSec-Fetch-Mode: navigate\r\n\r\n",
        )
        .unwrap();

    let mut response = String::new();
    client.read_to_string(&mut response).unwrap();
    assert!(response.contains("hello"));
    assert_eq!(last_path(), "/posts/hello?q=1");

    let seen = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(seen.contains(&format!("Host: 127.0.0.1:{port}")));
    assert!(seen.contains("Connection: close"));
}
