//! Talc 卸载程序：由 HTML 安装器写入安装目录，注册表里的 UninstallString 指向它。
//! 只做清理，不弹确认框（Windows「应用和功能」在启动它之前已经确认过一次）。
#![cfg_attr(windows, windows_subsystem = "windows")]

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::os::windows::process::CommandExt;
use std::process::Command;

/// 卸载时调用 reg / taskkill / cmd 也不弹出黑色控制台窗口。
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const PROG_ID: &str = "Talc.Markdown";

fn reg(args: &[&str]) {
    let _ = Command::new("reg")
        .creation_flags(CREATE_NO_WINDOW)
        .args(args)
        .output();
}

fn reg_delete(key: &str) {
    reg(&["delete", key, "/f"]);
}

/// 删除某个键下的具名值；键或值不存在时 reg 会返回非零，这里不关心。
fn reg_delete_value(key: &str, name: &str) {
    reg(&["delete", key, "/v", name, "/f"]);
}

fn reg_query_contains(key: &str, needle: &str) -> bool {
    Command::new("reg")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["query", key, "/ve"])
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).contains(needle))
        .unwrap_or(false)
}

fn remove_file(path: &Path) {
    if path.exists() {
        let _ = fs::remove_file(path);
    }
}

fn main() {
    let Ok(exe) = env::current_exe() else {
        return;
    };
    let Some(dir) = exe.parent().map(PathBuf::from) else {
        return;
    };

    // 应用还在运行的话先结束它，否则删不掉 talc.exe。
    let _ = Command::new("taskkill")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["/im", "talc.exe", "/f"])
        .output();

    // 快捷方式
    if let Some(appdata) = env::var_os("APPDATA") {
        let start = PathBuf::from(appdata).join(r"Microsoft\Windows\Start Menu\Programs\Talc.lnk");
        remove_file(&start);
    }
    if let Some(profile) = env::var_os("USERPROFILE") {
        remove_file(&PathBuf::from(profile).join(r"Desktop\Talc.lnk"));
    }

    // 文件关联：只清还指向 Talc 的部分
    reg_delete(r"HKCU\Software\Classes\Talc.Markdown");
    for ext in [".md", ".markdown"] {
        let key = format!(r"HKCU\Software\Classes\{ext}");
        if reg_query_contains(&key, PROG_ID) {
            reg(&["delete", &key, "/ve", "/f"]);
        }
        let open_with = format!(r"{key}\OpenWithProgids");
        reg_delete_value(&open_with, PROG_ID);
    }
    reg_delete(r"HKCU\Software\Talc");
    reg_delete_value(r"HKCU\Software\RegisteredApplications", "Talc");

    // 安装信息
    reg_delete(r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Talc");
    reg_delete(r"HKCU\Software\leipishu\Talc");

    // 程序文件
    for name in ["talc.exe", "md-file-light.ico", "md-file-dark.ico"] {
        remove_file(&dir.join(name));
    }

    // WebView 数据目录（不动用户的笔记与仓库）
    if let Some(local) = env::var_os("LOCALAPPDATA") {
        let _ = fs::remove_dir_all(PathBuf::from(local).join("com.leipishu.talc"));
    }
    if let Some(roaming) = env::var_os("APPDATA") {
        let _ = fs::remove_dir_all(PathBuf::from(roaming).join("com.leipishu.talc"));
    }

    // 自己删自己：交给 cmd 延时一秒，再删卸载程序与安装目录。
    let self_path = exe.to_string_lossy().replace('/', "\\");
    let dir_str = dir.to_string_lossy().replace('/', "\\");
    let script = format!(
        "ping -n 2 127.0.0.1 >nul & del /f /q \"{self_path}\" & rmdir \"{dir_str}\""
    );
    let _ = Command::new("cmd")
        .creation_flags(CREATE_NO_WINDOW)
        .raw_arg(format!("/C {script}"))
        .spawn();
}
