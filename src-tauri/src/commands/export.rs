//! 导出命令。只做路径规范化与分派：文档转换在 `talc-converter` 里，
//! PDF 打印在 `export_pdf` 里（系统浏览器无头打印）。

use talc_converter::{ExportFormat, ExportReport, ExportRequest, TableExportRequest};
use talc_core::{codes, AppError, Result};

/// 把请求里的路径统一成绝对路径：转换器要靠它推默认输出名、找相对图片。
fn tidy(mut request: ExportRequest) -> Result<ExportRequest> {
    request.path = talc_core::normalize(&request.path)?
        .to_string_lossy()
        .to_string();
    request.root = match request.root.as_deref() {
        Some(root) if !root.trim().is_empty() => {
            Some(talc_core::normalize(root)?.to_string_lossy().to_string())
        }
        _ => None,
    };
    request.options.target = match request.options.target.as_deref() {
        Some(target) if !target.trim().is_empty() => {
            Some(talc_core::normalize(target)?.to_string_lossy().to_string())
        }
        _ => None,
    };
    Ok(request)
}

#[tauri::command]
pub async fn export_document(
    app: tauri::AppHandle,
    request: ExportRequest,
) -> Result<ExportReport> {
    let request = tidy(request)?;
    if request.format == ExportFormat::Pdf {
        return super::export_pdf::export_pdf(app, request).await;
    }
    talc_converter::export(&request)
}

#[tauri::command]
pub fn export_table(mut request: TableExportRequest) -> Result<ExportReport> {
    // 表格导出支持未命名笔记（path 为 null）；目标来自保存对话框，必须是绝对路径。
    if let Some(target) = request.target.as_deref() {
        if !target.trim().is_empty() {
            request.target = Some(
                talc_core::normalize(target)?
                    .to_string_lossy()
                    .to_string(),
            );
        }
    }
    talc_converter::export_table(&request)
}

/// 导出弹窗左侧预览：只渲染 HTML 字符串，不落盘。
/// 放进阻塞线程池：大文档内嵌图片时编码 HTML 很吃 CPU，不能卡住 IPC/主线程。
#[tauri::command]
pub async fn preview_export(request: ExportRequest) -> Result<String> {
    let request = tidy(request)?;
    tauri::async_runtime::spawn_blocking(move || talc_converter::render_preview(&request))
        .await
        .map_err(|error| AppError::new(codes::EXPORT_FAILED, error.to_string()))?
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    fn request(path: &str) -> ExportRequest {
        ExportRequest {
            path: path.into(),
            root: None,
            text: "hello".into(),
            format: ExportFormat::Md,
            options: Default::default(),
            assets: Vec::new(),
        }
    }

    #[test]
    fn path_becomes_absolute() {
        let tidied = tidy(request("./note.md")).expect("normalized");
        assert!(std::path::Path::new(&tidied.path).is_absolute());
    }
}
