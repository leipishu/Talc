//! 导出命令。只做路径规范化，转换全在 `talc-converter` 里。

use talc_converter::{ExportReport, ExportRequest, TableExportRequest};
use talc_core::Result;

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
pub fn export_document(request: ExportRequest) -> Result<ExportReport> {
    talc_converter::export(&tidy(request)?)
}

#[tauri::command]
pub fn export_table(request: TableExportRequest) -> Result<ExportReport> {
    talc_converter::export_table(&request)
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;
    use talc_converter::ExportFormat;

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
