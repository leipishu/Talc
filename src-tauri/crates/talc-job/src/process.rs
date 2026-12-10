//! 起进程与杀进程树。
//!
//! 与 `talc-dev` 里那份形状相同：`npm` / `git` 都会 fork 子进程，
//! 只杀父进程会留下孤儿继续占端口或写文件。两处各自十行，比互相依赖更简单。
//!
//! 起进程走 `talc_core::process::command`：GUI 应用直接起控制台程序，
//! Windows 会多给一个空的黑色终端窗口。

use std::process::{Child, Stdio};

use talc_core::{codes, AppError, Result};

use crate::Spec;

pub fn spawn(spec: &Spec) -> Result<Child> {
    talc_core::process::command(&spec.program)
        .args(&spec.args)
        .current_dir(&spec.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| AppError::io(codes::DEV_SPAWN_FAILED, &err))
}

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
