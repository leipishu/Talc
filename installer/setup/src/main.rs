//! Talc HTML 安装器后端：前端是 `ui/` 里的静态页面，这里提供安装、选目录、
//! 窗口控制与启动应用的命令。主程序、文件图标、卸载程序在编译时以 Brotli 压缩
//! 形式嵌进 exe，安装时流式解压到目标目录，所以发布时只需要分发这一个文件。
#![cfg_attr(windows, windows_subsystem = "windows")]

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::os::windows::process::CommandExt;
use std::process::Command;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

const TALC_BR: &[u8] = include_bytes!("../payload/talc.exe.br");
const ICON_LIGHT_BR: &[u8] = include_bytes!("../payload/md-file-light.ico.br");
const ICON_DARK_BR: &[u8] = include_bytes!("../payload/md-file-dark.ico.br");
const UNINSTALLER_BR: &[u8] = include_bytes!("../payload/talc-uninstall.exe.br");
const MANIFEST: &str = include_str!("../payload/manifest.json");
const APP_CONFIG: &str = include_str!("../../../src-tauri/tauri.conf.json");

/// 子进程（taskkill / 快捷方式脚本等）不弹出黑色控制台窗口。
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const PROG_ID: &str = "Talc.Markdown";
const UNINSTALL_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Talc";
const ASSOC_OPEN_WITH: &str = "Talc.Markdown";

#[derive(Deserialize)]
struct Manifest {
    files: Vec<ManifestFile>,
}

#[derive(Deserialize)]
struct ManifestFile {
    #[serde(rename = "name")]
    _name: String,
    size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Info {
    version: String,
    publisher: String,
    default_dir: String,
    total_bytes: u64,
    installed_version: Option<String>,
    installed_dir: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InstallOptions {
    desktop_shortcut: bool,
    associate: bool,
    launch: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallReport {
    dir: String,
    launched: bool,
}

#[derive(Clone, Serialize)]
struct Progress {
    percent: u8,
    message: String,
}

fn manifest() -> Manifest {
    serde_json::from_str(MANIFEST).unwrap_or(Manifest { files: vec![] })
}

fn total_bytes() -> u64 {
    manifest().files.iter().map(|file| file.size).sum()
}

fn app_version() -> String {
    serde_json::from_str::<serde_json::Value>(APP_CONFIG)
        .ok()
        .and_then(|value| value.get("version").and_then(|v| v.as_str()).map(str::to_string))
        .unwrap_or_else(|| "0.1.0".into())
}

fn default_dir() -> String {
    std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("Talc"))
        .unwrap_or_else(|| PathBuf::from(r"C:\Talc"))
        .to_string_lossy()
        .to_string()
}

fn emit_progress(app: Option<&AppHandle>, percent: u8, message: &str) {
    if let Some(app) = app {
        let _ = app.emit(
            "install-progress",
            Progress {
                percent,
                message: message.to_string(),
            },
        );
    }
}

fn reg_path(key: &str) -> &str {
    key.strip_prefix(r"HKCU\").unwrap_or(key)
}

fn reg_get(key: &str, name: &str) -> Option<String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let root = hkcu.open_subkey(reg_path(key)).ok()?;
    root.get_value::<String, _>(name).ok()
}

fn reg_set(key: &str, name: Option<&str>, value: &str) -> Result<(), String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (root, _) = hkcu
        .create_subkey(reg_path(key))
        .map_err(|error| format!("写入注册表失败（{key}）：{error}"))?;
    let name = name.unwrap_or("");
    root.set_value(name, &value)
        .map_err(|error| format!("写入注册表失败（{key}）：{error}"))
}

fn reg_set_dword(key: &str, name: &str, value: u32) -> Result<(), String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (root, _) = hkcu
        .create_subkey(reg_path(key))
        .map_err(|error| format!("写入注册表失败（{key}）：{error}"))?;
    root.set_value(name, &value)
        .map_err(|error| format!("写入注册表失败（{key}）：{error}"))
}

fn installed_info() -> (Option<String>, Option<String>) {
    let version = reg_get(UNINSTALL_KEY, "DisplayVersion");
    let dir = reg_get(UNINSTALL_KEY, "InstallLocation")
        .or_else(|| reg_get(r"HKCU\Software\leipishu\Talc", ""));
    (version, dir)
}

/// 流式解压 Brotli 负载到目标文件。
fn write_payload(path: &Path, compressed: &'static [u8]) -> Result<(), String> {
    let mut reader = brotli::Decompressor::new(compressed, 16 * 1024);
    let mut file =
        File::create(path).map_err(|error| format!("创建 {} 失败：{error}", path.display()))?;
    io::copy(&mut reader, &mut file)
        .map_err(|error| format!("写入 {} 失败：{error}", path.display()))?;
    file.flush()
        .map_err(|error| format!("写入 {} 失败：{error}", path.display()))?;
    Ok(())
}

#[tauri::command]
fn installer_info() -> Info {
    let (installed_version, installed_dir) = installed_info();
    Info {
        version: app_version(),
        publisher: "leipishu".into(),
        default_dir: installed_dir.clone().unwrap_or_else(default_dir),
        total_bytes: total_bytes(),
        installed_version,
        installed_dir,
    }
}

#[tauri::command]
fn pick_folder(app: AppHandle, current: String) -> Option<String> {
    let mut builder = app.dialog().file().set_title("选择安装位置");
    if !current.trim().is_empty() {
        builder = builder.set_directory(current);
    }
    builder
        .blocking_pick_folder()
        .and_then(|path| path.into_path().ok())
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn win_minimize(window: WebviewWindow) {
    let _ = window.minimize();
}

#[tauri::command]
fn win_close(window: WebviewWindow) {
    let _ = window.close();
}

/// 关联页点「下一步」时调用：写文件关联注册表。
#[tauri::command]
fn apply_association(dir: String) -> Result<(), String> {
    let dir_path = PathBuf::from(dir.trim().replace('/', "\\"));
    let exe = dir_path.join("talc.exe");
    register_associations(&dir_path, &exe)
}

/// 完成页勾选「创建桌面快捷方式」时调用。
#[tauri::command]
fn create_desktop_shortcut(dir: String) -> Result<(), String> {
    let dir_path = PathBuf::from(dir.trim().replace('/', "\\"));
    let exe = dir_path.join("talc.exe");
    let profile = std::env::var_os("USERPROFILE").ok_or_else(|| "找不到用户目录".to_string())?;
    let desktop = PathBuf::from(profile).join(r"Desktop\Talc.lnk");
    create_shortcut(&desktop, &exe, "Talc — 一个全能的 Markdown 编辑器")
}

/// 升级页选「安装前卸载」时调用：运行旧版本的卸载程序并等待结束。
#[tauri::command]
async fn uninstall_previous(dir: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir_path = PathBuf::from(dir.trim().replace('/', "\\"));
        let ours = dir_path.join("talc-uninstall.exe");
        let legacy = dir_path.join("uninstall.exe");
        if ours.is_file() {
            let status = Command::new(&ours)
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(|error| format!("无法启动卸载程序：{error}"))?;
            if !status.success() {
                return Err("旧版本卸载失败".into());
            }
        } else if legacy.is_file() {
            let status = Command::new(&legacy)
                .creation_flags(CREATE_NO_WINDOW)
                .arg("/S")
                .status()
                .map_err(|error| format!("无法启动卸载程序：{error}"))?;
            if !status.success() {
                return Err("旧版本卸载失败".into());
            }
            let _ = fs::remove_file(&legacy);
        }
        Ok(())
    })
    .await
    .map_err(|error| format!("卸载线程出错：{error}"))?
}

#[tauri::command]
fn launch_app(path: String) -> Result<(), String> {
    let exe = PathBuf::from(&path);
    let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    Command::new(&exe)
        .current_dir(&dir)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("无法启动 Talc：{error}"))
}

fn run_checked(program: &str, args: &[String]) -> Result<(), String> {
    let output = Command::new(program)
        .creation_flags(CREATE_NO_WINDOW)
        .args(args)
        .output()
        .map_err(|error| format!("无法执行 {program}：{error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(format!("{program} 执行失败：{detail}"))
    }
}

fn ps_quote(path: &Path) -> String {
    path.to_string_lossy().replace('\'', "''")
}

/// 用 PowerShell 的 WScript.Shell 创建快捷方式，避免额外引入 COM 依赖。
fn create_shortcut(lnk: &Path, target: &Path, description: &str) -> Result<(), String> {
    if let Some(parent) = lnk.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let workdir = target.parent().unwrap_or(target);
    let script = format!(
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{}');\
         $s.TargetPath='{}';$s.WorkingDirectory='{}';$s.IconLocation='{},0';\
         $s.Description='{}';$s.Save()",
        ps_quote(lnk),
        ps_quote(target),
        ps_quote(workdir),
        ps_quote(target),
        description.replace('\'', "''"),
    );
    let utf16: Vec<u8> = script
        .encode_utf16()
        .flat_map(|unit| unit.to_le_bytes())
        .collect();
    let encoded = base64::engine::general_purpose::STANDARD.encode(utf16);
    run_checked(
        "powershell",
        &[
            "-NoProfile".into(),
            "-NonInteractive".into(),
            "-ExecutionPolicy".into(),
            "Bypass".into(),
            "-WindowStyle".into(),
            "Hidden".into(),
            "-EncodedCommand".into(),
            encoded,
        ],
    )
}

fn register_associations(dir: &Path, exe: &Path) -> Result<(), String> {
    let prog = format!(r"HKCU\Software\Classes\{PROG_ID}");
    let icon = format!("{},0", dir.join("md-file-light.ico").to_string_lossy());
    reg_set(&prog, None, "Markdown 文档")?;
    reg_set(&format!(r"{prog}\DefaultIcon"), None, &icon)?;
    reg_set(&format!(r"{prog}\shell"), None, "open")?;
    reg_set(&format!(r"{prog}\shell\open"), None, "使用 Talc 打开")?;
    reg_set(
        &format!(r"{prog}\shell\open\command"),
        None,
        &format!("\"{}\" \"%1\"", exe.to_string_lossy()),
    )?;
    for ext in [".md", ".markdown"] {
        let key = format!(r"HKCU\Software\Classes\{ext}");
        reg_set(&key, None, PROG_ID)?;
        reg_set(
            &format!(r"{key}\OpenWithProgids"),
            Some(ASSOC_OPEN_WITH),
            "",
        )?;
    }
    let caps = r"HKCU\Software\Talc\Capabilities";
    reg_set(caps, Some("ApplicationName"), "Talc")?;
    reg_set(caps, Some("ApplicationDescription"), "Markdown 写作工作台")?;
    let files = format!(r"{caps}\FileAssociations");
    reg_set(&files, Some(".md"), PROG_ID)?;
    reg_set(&files, Some(".markdown"), PROG_ID)?;
    reg_set(
        r"HKCU\Software\RegisteredApplications",
        Some("Talc"),
        r"Software\Talc\Capabilities",
    )?;
    Ok(())
}

fn write_registry(dir: &Path, exe: &Path, version: &str) -> Result<(), String> {
    let dir_str = dir.to_string_lossy().to_string();
    let exe_str = exe.to_string_lossy().to_string();
    let uninstaller = dir.join("talc-uninstall.exe");
    reg_set(r"HKCU\Software\leipishu\Talc", None, &dir_str)?;
    reg_set(UNINSTALL_KEY, Some("DisplayName"), "Talc")?;
    reg_set(UNINSTALL_KEY, Some("DisplayVersion"), version)?;
    reg_set(UNINSTALL_KEY, Some("Publisher"), "leipishu")?;
    reg_set(UNINSTALL_KEY, Some("DisplayIcon"), &format!("{exe_str},0"))?;
    reg_set(UNINSTALL_KEY, Some("InstallLocation"), &dir_str)?;
    reg_set(
        UNINSTALL_KEY,
        Some("UninstallString"),
        &format!("\"{}\"", uninstaller.to_string_lossy()),
    )?;
    reg_set(
        UNINSTALL_KEY,
        Some("URLInfoAbout"),
        "https://github.com/leipishu/Talc",
    )?;
    reg_set_dword(UNINSTALL_KEY, "NoModify", 1)?;
    reg_set_dword(UNINSTALL_KEY, "NoRepair", 1)?;
    let size_kb = (total_bytes() / 1024).max(1) as u32;
    reg_set_dword(UNINSTALL_KEY, "EstimatedSize", size_kb)?;
    Ok(())
}

/// 升级时如果换了目录，把旧目录里的程序文件清掉（不动用户的笔记与仓库）。
fn clean_previous_dir(previous: &str, current: &Path) {
    let old = PathBuf::from(previous);
    if old == current || !old.is_dir() {
        return;
    }
    for name in ["talc.exe", "md-file-light.ico", "md-file-dark.ico", "talc-uninstall.exe"] {
        let _ = fs::remove_file(old.join(name));
    }
    let _ = fs::remove_dir(&old);
}

fn run_install(
    app: Option<&AppHandle>,
    dir: String,
    options: InstallOptions,
) -> Result<InstallReport, String> {
    let trimmed = dir.trim();
    if trimmed.is_empty() {
        return Err("安装位置不能为空".into());
    }
    let dir_path = PathBuf::from(trimmed.replace('/', "\\"));
    if !dir_path.is_absolute() {
        return Err("安装位置需要是完整路径，例如 C:\\Users\\你的名字\\AppData\\Local\\Talc".into());
    }

    let (_, previous_dir) = installed_info();
    // 覆盖安装前先结束正在运行的 Talc，否则主程序文件被占用写不进去。
    let _ = Command::new("taskkill")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["/im", "talc.exe", "/f"])
        .output();

    emit_progress(app, 6, "正在准备安装目录…");
    fs::create_dir_all(&dir_path).map_err(|error| format!("无法创建安装目录：{error}"))?;

    emit_progress(app, 14, "正在解压 Talc 主程序…");
    write_payload(&dir_path.join("talc.exe"), TALC_BR)?;

    emit_progress(app, 62, "正在写入文件图标…");
    write_payload(&dir_path.join("md-file-light.ico"), ICON_LIGHT_BR)?;
    write_payload(&dir_path.join("md-file-dark.ico"), ICON_DARK_BR)?;

    emit_progress(app, 68, "正在写入卸载程序…");
    write_payload(&dir_path.join("talc-uninstall.exe"), UNINSTALLER_BR)?;

    let exe = dir_path.join("talc.exe");
    let version = app_version();

    emit_progress(app, 76, "正在写入安装信息…");
    write_registry(&dir_path, &exe, &version)?;
    if options.associate {
        register_associations(&dir_path, &exe)?;
    }

    emit_progress(app, 86, "正在创建快捷方式…");
    if let Some(appdata) = std::env::var_os("APPDATA") {
        let start = PathBuf::from(appdata).join(r"Microsoft\Windows\Start Menu\Programs\Talc.lnk");
        create_shortcut(&start, &exe, "Talc — 一个全能的 Markdown 编辑器")?;
    }
    if options.desktop_shortcut {
        if let Some(profile) = std::env::var_os("USERPROFILE") {
            let desktop = PathBuf::from(profile).join(r"Desktop\Talc.lnk");
            create_shortcut(&desktop, &exe, "Talc — 一个全能的 Markdown 编辑器")?;
        }
    }

    if let Some(previous) = previous_dir {
        clean_previous_dir(&previous, &dir_path);
    }

    emit_progress(app, 96, "正在完成…");
    let launched = if options.launch {
        Command::new(&exe)
            .current_dir(&dir_path)
            .spawn()
            .is_ok()
    } else {
        false
    };
    emit_progress(app, 100, "安装完成");
    Ok(InstallReport {
        dir: dir_path.to_string_lossy().to_string(),
        launched,
    })
}

#[tauri::command]
async fn install(
    app: AppHandle,
    dir: String,
    options: InstallOptions,
) -> Result<InstallReport, String> {
    tauri::async_runtime::spawn_blocking(move || run_install(Some(&app), dir, options))
        .await
        .map_err(|error| format!("安装线程出错：{error}"))?
}

fn main() {
    // 静默安装：Talc_<version>_x64-setup.exe --silent --dir=<目录> [--no-desktop] [--no-assoc]
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|arg| arg == "--silent") {
        let dir = args
            .iter()
            .find_map(|arg| arg.strip_prefix("--dir="))
            .unwrap_or("")
            .to_string();
        let options = InstallOptions {
            desktop_shortcut: !args.iter().any(|arg| arg == "--no-desktop"),
            associate: !args.iter().any(|arg| arg == "--no-assoc"),
            launch: false,
        };
        if let Err(error) = run_install(None, dir, options) {
            eprintln!("talc-setup: {error}");
            std::process::exit(1);
        }
        return;
    }

    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            installer_info,
            pick_folder,
            install,
            apply_association,
            create_desktop_shortcut,
            uninstall_previous,
            launch_app,
            win_minimize,
            win_close
        ])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
            }
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("talc-setup: {error}");
    }
}
