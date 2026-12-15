//! XLSX：只服务表格工具条上的"导出这一张表"。
//!
//! 不引入 xlsx 写入库：一张表只需要内联字符串、几组样式、列宽、冻结与筛选，
//! 直接拼 SpreadsheetML 再 zip 起来，体积和依赖都最小。

use std::io::{Cursor, Write};

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::api::TableExportRequest;

const MAX_ROWS: usize = 1_048_576;
const MAX_COLS: usize = 16_384;

pub fn render(request: &TableExportRequest) -> Result<Vec<u8>, String> {
    let columns = request.rows.iter().map(Vec::len).max().unwrap_or(1).max(1);
    if request.rows.len() > MAX_ROWS || columns > MAX_COLS {
        return Err("表格超出 Excel 的行列上限".to_string());
    }
    let sheet = worksheet(request, columns)?;
    let styles = styles_xml();
    let workbook = workbook_xml(&sheet_name(request.path.as_deref()));
    let files: Vec<(&str, String)> = vec![
        ("[Content_Types].xml", content_types()),
        ("_rels/.rels", root_rels()),
        ("docProps/core.xml", core_xml()),
        ("docProps/app.xml", app_xml()),
        ("xl/workbook.xml", workbook),
        ("xl/_rels/workbook.xml.rels", workbook_rels()),
        ("xl/styles.xml", styles),
        ("xl/worksheets/sheet1.xml", sheet),
    ];

    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    for (name, content) in files {
        writer
            .start_file(name, options)
            .map_err(|error| error.to_string())?;
        writer
            .write_all(content.as_bytes())
            .map_err(|error| error.to_string())?;
    }
    let cursor = writer.finish().map_err(|error| error.to_string())?;
    Ok(cursor.into_inner())
}

fn worksheet(request: &TableExportRequest, columns: usize) -> Result<String, String> {
    let rows = &request.rows;
    let mut out = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">",
    );
    let last_col = column_name(columns.saturating_sub(1));
    let last_row = rows.len().max(1);
    out.push_str(&format!("<dimension ref=\"A1:{last_col}{last_row}\"/>"));
    out.push_str("<sheetViews><sheetView workbookViewId=\"0\">");
    if request.header && rows.len() > 1 {
        out.push_str(
            "<pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/>",
        );
    }
    out.push_str("</sheetView></sheetViews>");

    out.push_str("<cols>");
    for column in 0..columns {
        let width = column_width(request, column);
        out.push_str(&format!(
            "<col min=\"{n}\" max=\"{n}\" width=\"{width:.2}\" customWidth=\"1\"/>",
            n = column + 1
        ));
    }
    out.push_str("</cols><sheetData>");

    for (row_index, row) in rows.iter().enumerate() {
        let header = request.header && row_index == 0;
        out.push_str(&format!("<row r=\"{}\">", row_index + 1));
        for column in 0..columns {
            let value = row.get(column).map(String::as_str).unwrap_or("");
            let style = style_index(request, column, header);
            let reference = format!("{}{}", column_name(column), row_index + 1);
            if value.is_empty() {
                out.push_str(&format!("<c r=\"{reference}\" s=\"{style}\"/>"));
            } else {
                out.push_str(&format!(
                    "<c r=\"{reference}\" s=\"{style}\" t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>",
                    xml_escape(value)
                ));
            }
        }
        out.push_str("</row>");
    }
    out.push_str("</sheetData>");
    if request.header && rows.len() > 1 {
        out.push_str(&format!(
            "<autoFilter ref=\"A1:{last_col}{}\"/>",
            rows.len()
        ));
    }
    out.push_str("</worksheet>");
    Ok(out)
}

/// 0/1/2 正文左中右，3/4/5 表头左中右。
fn style_index(request: &TableExportRequest, column: usize, header: bool) -> u8 {
    let align = match request.align.get(column).map(String::as_str) {
        Some("center") => 1,
        Some("right") => 2,
        _ => 0,
    };
    if header {
        3 + align
    } else {
        align
    }
}

fn styles_xml() -> String {
    let mut out = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">",
    );
    out.push_str(
        "<fonts count=\"2\">\
<font><sz val=\"11\"/><color rgb=\"FF2B2B2E\"/><name val=\"Calibri\"/></font>\
<font><b/><sz val=\"11\"/><color rgb=\"FF1D1D1F\"/><name val=\"Calibri\"/></font>\
</fonts>",
    );
    out.push_str(
        "<fills count=\"3\">\
<fill><patternFill patternType=\"none\"/></fill>\
<fill><patternFill patternType=\"gray125\"/></fill>\
<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFEBEBED\"/><bgColor indexed=\"64\"/></patternFill></fill>\
</fills>",
    );
    out.push_str(
        "<borders count=\"2\">\
<border><left/><right/><top/><bottom/><diagonal/></border>\
<border>\
<left style=\"thin\"><color rgb=\"FFD8D8DC\"/></left>\
<right style=\"thin\"><color rgb=\"FFD8D8DC\"/></right>\
<top style=\"thin\"><color rgb=\"FFD8D8DC\"/></top>\
<bottom style=\"thin\"><color rgb=\"FFD8D8DC\"/></bottom>\
<diagonal/></border>\
</borders>",
    );
    out.push_str(
        "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>",
    );
    out.push_str("<cellXfs count=\"6\">");
    for header in [false, true] {
        for align in ["left", "center", "right"] {
            let font = if header { 1 } else { 0 };
            let fill = if header { 2 } else { 0 };
            out.push_str(&format!(
                "<xf numFmtId=\"0\" fontId=\"{font}\" fillId=\"{fill}\" borderId=\"1\" xfId=\"0\" applyAlignment=\"1\" applyBorder=\"1\" applyFill=\"1\" applyFont=\"1\">\
<alignment horizontal=\"{align}\" vertical=\"top\" wrapText=\"1\"/></xf>"
            ));
        }
    }
    out.push_str("</cellXfs>");
    out.push_str(
        "<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles>\
</styleSheet>",
    );
    out
}

fn workbook_xml(sheet_name: &str) -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" \
xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\">\
<sheets><sheet name=\"{}\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>",
        xml_escape(sheet_name)
    )
}

fn content_types() -> String {
    String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">\
<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>\
<Default Extension=\"xml\" ContentType=\"application/xml\"/>\
<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>\
<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>\
<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>\
<Override PartName=\"/docProps/core.xml\" ContentType=\"application/vnd.openxmlformats-package.core-properties+xml\"/>\
<Override PartName=\"/docProps/app.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.extended-properties+xml\"/>\
</Types>",
    )
}

fn root_rels() -> String {
    String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">\
<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/>\
<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties\" Target=\"docProps/core.xml\"/>\
<Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties\" Target=\"docProps/app.xml\"/>\
</Relationships>",
    )
}

fn workbook_rels() -> String {
    String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">\
<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/>\
<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/>\
</Relationships>",
    )
}

fn core_xml() -> String {
    String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" \
xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:dcterms=\"http://purl.org/dc/terms/\" \
xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"><dc:creator>Talc</dc:creator></cp:coreProperties>",
    )
}

fn app_xml() -> String {
    String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
<Properties xmlns=\"http://schemas.openxmlformats.org/officeDocument/2006/extended-properties\">\
<Application>Talc</Application></Properties>",
    )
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

fn column_name(mut index: usize) -> String {
    let mut out = Vec::new();
    index += 1;
    while index > 0 {
        let rem = (index - 1) % 26;
        out.push((b'A' + rem as u8) as char);
        index = (index - 1) / 26;
    }
    out.iter().rev().collect()
}

/// 工作表名：Excel 不允许 `[]:*?/\`、首尾单引号，且最长 31 个 UTF-16 单元。
fn sheet_name(path: Option<&str>) -> String {
    let stem = path
        .and_then(|path| path.split(['/', '\\']).next_back())
        .map(|name| name.trim_end_matches(".md").trim_end_matches(".mdx"))
        .unwrap_or("表格");
    let cleaned: String = stem
        .chars()
        .filter(|ch| !matches!(ch, '[' | ']' | ':' | '*' | '?' | '/' | '\\') && !ch.is_control())
        .collect();
    let trimmed = cleaned.trim_matches('\'');
    let mut out = String::new();
    for ch in trimmed.chars() {
        if out.encode_utf16().count() + ch.len_utf16() > 31 {
            break;
        }
        out.push(ch);
    }
    if out.is_empty() {
        "表格".to_string()
    } else if out.eq_ignore_ascii_case("history") {
        "History_".to_string()
    } else {
        out
    }
}

fn xml_escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 8);
    for ch in text.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            // XML 1.0 不允许的控制字符直接去掉
            c if c.is_control() && !matches!(c, '\t' | '\n' | '\r') => {}
            c => out.push(c),
        }
    }
    out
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
                vec!["导出 <a&b>".into(), "80%".into()],
            ],
            align: vec!["left".into(), "right".into()],
            header: true,
            target: None,
        }
    }

    #[test]
    fn writes_a_valid_zip() {
        let bytes = render(&request()).expect("xlsx");
        assert_eq!(&bytes[..2], b"PK");
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).expect("zip");
        let mut sheet = String::new();
        std::io::Read::read_to_string(
            &mut archive.by_name("xl/worksheets/sheet1.xml").expect("sheet"),
            &mut sheet,
        )
        .expect("read");
        assert!(sheet.contains("导出 &lt;a&amp;b&gt;"));
        assert!(sheet.contains("autoFilter ref=\"A1:B2\""));
    }

    #[test]
    fn sheet_name_is_sanitised() {
        assert_eq!(sheet_name(Some("D:/a/b:周报?.md")), "b周报");
        assert_eq!(sheet_name(None), "表格");
        assert_eq!(sheet_name(Some("a/History.md")), "History_");
    }
}
