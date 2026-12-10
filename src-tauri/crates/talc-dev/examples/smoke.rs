//! 手工冒烟：起一个真实进程，看状态、日志与停止是否按预期走。
//!
//! `cargo run -p talc-dev --example smoke -- <root> node server.mjs`
//!
//! 需要一个会打印 URL 的命令；CI 不跑这个（它要 node / hugo 之类的真实服务器）。

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (Some(root), Some(program)) = (args.first(), args.get(1)) else {
        eprintln!("用法: smoke <root> <program> [args...]");
        return;
    };

    let root = Path::new(root);
    let rest: Vec<String> = args.iter().skip(2).cloned().collect();
    let on_change: talc_dev::OnChange = Arc::new(|status| {
        println!("[event] {:?} url={:?}", status.state, status.url);
    });

    match talc_dev::start(root, program, &rest, 4173, on_change) {
        Ok(status) => println!("started: pid={:?} port={}", status.pid, status.port),
        Err(err) => {
            eprintln!("start failed: {}", err.code);
            return;
        }
    }

    std::thread::sleep(Duration::from_secs(3));
    println!("status: {:?}", talc_dev::status(root).state);
    for line in talc_dev::log(root) {
        println!("  | {line}");
    }

    println!("stop: {:?}", talc_dev::stop(root).map(|item| item.state));
    println!("after: {:?}", talc_dev::status(root).state);
}
