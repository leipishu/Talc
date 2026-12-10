//! 进程的起与杀。
//!
//! 起进程一律走 `talc_core::process::command`：应用是 GUI 子系统，
//! 直接 `Command::new` 会给 `npm` 这类控制台程序新开一个空的黑色终端窗口。

use std::path::Path;
use std::process::{Child, Stdio};

use talc_core::{codes, AppError, Result};

pub fn spawn(root: &Path, program: &str, args: &[String]) -> Result<Child> {
    talc_core::process::command(program)
        .args(args)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| AppError::io(codes::DEV_SPAWN_FAILED, &err))
}

/// 杀掉整棵进程树。
///
/// `npm run dev` 会 fork 出 node，只杀父进程会留下孤儿继续占端口。
/// Windows 用 `taskkill /T`，其余平台先杀子进程再杀自己。
/// workspace 禁用了 `unsafe`，拿不到 `setpgid`，所以没有更干净的进程组方案——
/// 这也是「停止失败时要把 PID 告诉用户」的原因。
#[cfg(windows)]
pub fn kill_tree(pid: u32) {
    let _ = talc_core::process::command("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .output();
}

#[cfg(not(windows))]
pub fn kill_tree(pid: u32) {
    let _ = std::process::Command::new("pkill")
        .args(["-TERM", "-P", &pid.to_string()])
        .output();
    let _ = std::process::Command::new("kill")
        .args(["-TERM", &pid.to_string()])
        .output();
}
