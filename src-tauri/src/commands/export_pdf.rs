//! PDF 导出：复用 HTML 后端，再交给系统里的 Chromium（Edge/Chrome）无头打印。
//!
//! 不再把 Typst 排版引擎静态链接进主程序：那套依赖占了约 20MB 以上，
//! 而 Chromium 本来就在系统里（WebView2 的宿主），打印出的 PDF 同样是真文本、
//! 矢量公式与可搜索中文。实现只用 `std::process::Command`，不引入 unsafe FFI。

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use talc_converter::{ExportReport, ExportRequest};
use talc_core::{codes, AppError, Result};

const PRINT_TIMEOUT: Duration = Duration::from_secs(10);

pub async fn export_pdf(app: tauri::AppHandle, request: ExportRequest) -> Result<ExportReport> {
    let started = Instant::now();
    let (html, warnings) = talc_converter::render_html_document(&request)?;
    let target = talc_converter::resolve_export_target(&request)?;
    talc_converter::ensure_parent(&target)?;
    let temp_base = temp_base(&app, &target);

    let target_for_print = target.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || {
        print_html(&html, &target_for_print, &temp_base)
    })
    .await
    .map_err(|error| AppError::new(codes::EXPORT_FAILED, error.to_string()))?;
    outcome?;

    let bytes = std::fs::metadata(&target)
        .map(|meta| meta.len())
        .map_err(|error| AppError::io(codes::FILE_UNWRITABLE, &error))?;
    Ok(ExportReport {
        path: target.to_string_lossy().to_string(),
        bytes,
        elapsed_ms: started.elapsed().as_millis() as u64,
        warnings,
    })
}

/// 临时 HTML 与浏览器 profile 必须落在当前进程有写权限的目录。
/// Windows 开发构建的进程常是 Low 完整性，系统 `%TEMP%` 在 Medium 目录里
/// 会被拒绝（表现为"文件写不进去"）；优先用应用自己的 cache 目录，
/// 再退到目标文件同目录。
fn temp_base(app: &tauri::AppHandle, target: &Path) -> PathBuf {
    use tauri::Manager;
    let candidates = [
        app.path()
            .app_cache_dir()
            .ok()
            .map(|dir| dir.join("export-tmp")),
        app.path()
            .app_local_data_dir()
            .ok()
            .map(|dir| dir.join("export-tmp")),
    ];
    for candidate in candidates.into_iter().flatten() {
        if std::fs::create_dir_all(&candidate).is_ok() {
            return candidate;
        }
    }
    target
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .map(Path::to_path_buf)
        .unwrap_or_else(std::env::temp_dir)
}

fn print_html(html: &str, target: &Path, temp_base: &Path) -> Result<()> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_nanos())
        .unwrap_or_default();
    let temp = temp_base.join(format!("talc-export-{}-{stamp}", std::process::id()));
    std::fs::create_dir_all(&temp).map_err(|error| AppError::io(codes::FILE_UNWRITABLE, &error))?;
    let html_path = temp.join("document.html");
    let profile = temp.join("profile");
    let result = (|| -> Result<()> {
        std::fs::write(&html_path, html)
            .map_err(|error| AppError::io(codes::FILE_UNWRITABLE, &error))?;
        let url = url::Url::from_file_path(&html_path)
            .map_err(|_| AppError::new(codes::EXPORT_FAILED, "临时 HTML 路径无法转成 URL"))?;
        let mut last_error = String::from("系统里没有找到 Edge / Chrome");
        for browser in browsers() {
            // 一次性的无头打印始终带 --no-sandbox：导出的是本地生成并清洗过的
            // 静态 HTML，而带沙箱启动在 Windows 低完整性/受限环境下会卡在命名管道
            // 上（曾要等满超时再重试），把整次导出拖到 10 秒以上。
            match run_browser(&browser, &profile, target, &url) {
                Ok(()) => {
                    if target.is_file() {
                        return Ok(());
                    }
                    last_error = format!("{} 没有生成 PDF 文件", browser.display());
                }
                Err(error) => last_error = error,
            }
        }
        Err(AppError::new(codes::EXPORT_FAILED, last_error))
    })();
    let _ = std::fs::remove_dir_all(&temp);
    if result.is_err() {
        let _ = std::fs::remove_file(target);
    }
    result
}

fn run_browser(
    browser: &Path,
    profile: &Path,
    target: &Path,
    url: &url::Url,
) -> std::result::Result<(), String> {
    let print_arg = format!("--print-to-pdf={}", target.to_string_lossy());
    let profile_arg = format!("--user-data-dir={}", profile.to_string_lossy());
    let mut command = Command::new(browser);
    let args = [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-sync",
        "--disable-component-update",
        "--no-pdf-header-footer",
        "--no-sandbox",
        print_arg.as_str(),
        profile_arg.as_str(),
    ];
    command
        .args(args)
        .arg(url.as_str())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("启动 {} 失败：{error}", browser.display()))?;
    let deadline = Instant::now() + PRINT_TIMEOUT;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                if status.success() {
                    return Ok(());
                }
                return Err(format!("{} 退出码 {:?}", browser.display(), status.code()));
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!("{} 打印超时", browser.display()));
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(error) => return Err(format!("等待 {} 失败：{error}", browser.display())),
        }
    }
}

fn browsers() -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(windows)]
    {
        let roots = ["ProgramFiles(x86)", "ProgramFiles", "LocalAppData"];
        let names = [
            "Microsoft\\Edge\\Application\\msedge.exe",
            "Google\\Chrome\\Application\\chrome.exe",
            "Chromium\\Application\\chrome.exe",
        ];
        for root in roots {
            if let Ok(base) = std::env::var(root) {
                for name in names {
                    let path = PathBuf::from(&base).join(name);
                    if path.is_file() {
                        out.push(path);
                    }
                }
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        for path in [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ] {
            let path = PathBuf::from(path);
            if path.is_file() {
                out.push(path);
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        for name in [
            "google-chrome",
            "google-chrome-stable",
            "chromium",
            "chromium-browser",
            "microsoft-edge",
            "microsoft-edge-stable",
        ] {
            out.push(PathBuf::from(name));
        }
    }
    out
}

#[cfg(all(test, windows))]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn prints_html_to_pdf_with_system_browser() {
        if browsers().is_empty() {
            return;
        }
        let base = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("workspace root")
            .join("target/pdf-test");
        std::fs::create_dir_all(&base).expect("tmp dir");
        let target = base.join(format!("talc-pdf-test-{}.pdf", std::process::id()));
        let _ = std::fs::remove_file(&target);
        print_html(
            "<!doctype html><html><body><h1>你好 PDF</h1><p>hello</p></body></html>",
            &target,
            &base,
        )
        .expect("print");
        let bytes = std::fs::read(&target).expect("pdf");
        assert!(bytes.starts_with(b"%PDF"));
        assert!(bytes.len() > 1000);
        let _ = std::fs::remove_file(&target);
    }
}
