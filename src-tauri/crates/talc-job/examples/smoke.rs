//! 手工冒烟：起一条会报进度的命令，看事件流是否按预期走。
//!
//! `cargo run -p talc-job --example smoke -- node -e "..."`
//!
//! CI 不跑这个：它要一个真实进程。

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(program) = args.first() else {
        eprintln!("用法: smoke <program> [args...]");
        return;
    };

    let spec = talc_job::Spec {
        program: program.clone(),
        args: args[1..].to_vec(),
        cwd: std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
    };
    let on_event: talc_job::OnEvent = Arc::new(|event| {
        println!(
            "[event] id={} {:?} percent={:?} detail={:?} tail={:?}",
            event.id, event.state, event.percent, event.detail, event.message
        );
    });

    match talc_job::start(spec, on_event) {
        Ok(id) => println!("job {id} started"),
        Err(err) => {
            eprintln!("start failed: {}", err.code);
            return;
        }
    }

    std::thread::sleep(Duration::from_secs(3));
}
