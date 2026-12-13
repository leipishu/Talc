//! XLSX：只服务表格工具条上的"导出这一张表"。
//!
//! 输入是编辑器里已经解析好的行列（`TableData`），不经过 Markdown——少一次
//! 解析就少一处可能对不上的地方。保真的重点是：表头加粗带底色、逐列对齐、
//! 列宽按内容估算、首行冻结。

use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook, XlsxError};

use crate::api::TableExportRequest;
use crate::theme::LIGHT;

pub fn render(request: &TableExportRequest) -> Result<Vec<u8>, String> {
    let mut workbook = Workbook::new();
    let sheet = workbook.add_worksheet();
    sheet
        .set_name(sheet_name(request.path.as_deref()))
        .map_err(text)?;

    let columns = request.rows.iter().map(Vec::len).max().unwrap_or(1).max(1);

    for (row_index, row) in request.rows.iter().enumerate() {
        let header = request.header && row_index == 0;
        for column in 0..columns {
            let value = row.get(column).map(String::as_str).unwrap_or("");
            let format = cell_format(request, column, header);
            sheet
                .write_with_format(row_index as u32, column as u16, value, &format)
                .map_err(text)?;
        }
    }

    for column in 0..columns {
        let width = column_width(request, column);
        sheet.set_column_width(column as u16, width).map_err(text)?;
    }

    if request.header && request.rows.len() > 1 {
        // 冻结首行：长表往下翻时表头还在
        sheet.set_freeze_panes(1, 0).map_err(text)?;
        let last_row = request.rows.len() as u32 - 1;
        sheet
            .autofilter(0, 0, last_row, columns as u16 - 1)
            .map_err(text)?;
    }

    workbook.save_to_buffer().map_err(text)
}

fn text(error: XlsxError) -> String {
    error.to_string()
}

fn cell_format(request: &TableExportRequest, column: usize, header: bool) -> Format {
    let align = match request.align.get(column).map(String::as_str) {
        Some("center") => FormatAlign::Center,
        Some("right") => FormatAlign::Right,
        _ => FormatAlign::Left,
    };
    let mut format = Format::new()
        .set_align(align)
        .set_align(FormatAlign::Top)
        .set_text_wrap()
        .set_border(FormatBorder::Thin)
        .set_border_color(Color::RGB(0xD8_D8_DC));
    if header {
        format = format
            .set_bold()
            .set_background_color(Color::RGB(0xEB_EB_ED))
            .set_font_color(Color::RGB(0x1D_1D_1F));
    } else {
        format = format.set_font_color(Color::RGB(0x2B_2B_2E));
    }
    let _ = LIGHT;
    format
}

/// 列宽：按最长内容估，中文字符算两格；上下限避免一列吃掉整屏。
fn column_width(request: &TableExportRequest, column: usize) -> f64 {
    let widest = request
        .rows
        .iter()
        .filter_map(|row| row.get(column))
        .map(|cell| {
            cell.chars()
                .map(|ch| if ch.is_ascii() { 1.0 } else { 2.0 })
                .sum::<f64>()
        })
        .fold(0.0_f64, f64::max);
    (widest + 4.0).clamp(8.0, 60.0)
}

/// 工作表名：Excel 不允许 `[]:*?/\`，且最长 31 个字符。
fn sheet_name(path: Option<&str>) -> String {
    let stem = path
        .and_then(|path| path.split(['/', '\\']).next_back())
        .map(|name| name.trim_end_matches(".md").trim_end_matches(".mdx"))
        .unwrap_or("表格");
    let cleaned: String = stem
        .chars()
        .filter(|ch| !matches!(ch, '[' | ']' | ':' | '*' | '?' | '/' | '\\'))
        .take(31)
        .collect();
    if cleaned.is_empty() {
        "表格".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    fn request() -> TableExportRequest {
        TableExportRequest {
            path: Some("D:/notes/周报.md".into()),
            rows: vec![
                vec!["项目".into(), "进度".into()],
                vec!["导出".into(), "80%".into()],
            ],
            align: vec!["left".into(), "right".into()],
            header: true,
            target: None,
        }
    }

    #[test]
    fn writes_a_valid_zip() {
        let bytes = render(&request()).expect("xlsx");
        // xlsx 是 zip：开头是 PK
        assert_eq!(&bytes[..2], b"PK");
        assert!(bytes.len() > 1000);
    }

    #[test]
    fn sheet_name_is_sanitised() {
        assert_eq!(sheet_name(Some("D:/a/b:周报?.md")), "b周报");
        assert_eq!(sheet_name(None), "表格");
    }
}
