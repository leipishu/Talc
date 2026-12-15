//! 导出前抓远程图片。放在 Rust 侧用系统 `curl`，避开 WebView 的 CORS 限制，
//! 也不把 HTTP/TLS 客户端静态链接进主程序。

use std::process::Command;

use base64::Engine;
use talc_core::{codes, AppError, Result};

const LIMIT: u64 = 12 * 1024 * 1024;

#[tauri::command]
pub fn fetch_remote_image(url: String) -> Result<String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err(AppError::new(
            codes::EXPORT_FAILED,
            "只支持 http/https 图片地址",
        ));
    }
    let bytes = download(trimmed)?;
    if bytes.len() as u64 > LIMIT {
        return Err(AppError::new(codes::EXPORT_FAILED, "远程图片超过 12MB"));
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

fn download(url: &str) -> Result<Vec<u8>> {
    let mut command = Command::new("curl");
    command
        .args([
            "-L",
            "--fail",
            "--silent",
            "--show-error",
            "--max-time",
            "8",
            "--max-filesize",
            "12582912",
            "--proto",
            "=http,https",
            "--proto-redir",
            "=http,https",
        ])
        .arg(url);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let output = command
        .output()
        .map_err(|error| AppError::new(codes::EXPORT_FAILED, format!("curl 不可用：{error}")))?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::new(
            codes::EXPORT_FAILED,
            format!("下载远程图片失败：{}", detail.trim()),
        ));
    }
    Ok(output.stdout)
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_http_urls() {
        assert!(fetch_remote_image("file:///etc/passwd".into()).is_err());
        assert!(fetch_remote_image("javascript:alert(1)".into()).is_err());
    }
}
