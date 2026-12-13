//! `<table>` 块 → IR 表格。
//!
//! 三个后端都要能画表格，所以 HTML 表格在解析阶段就折成 IR，而不是原样透传。
//! `rowspan` / `colspan` 目前只保留单元格内容：合并信息会在后续版本进 IR。

use super::{attr, decode, pieces, tag as parse_tag, Piece};
use crate::ir::{Align, Inline, Table};

/// 块级 HTML 里的 `<table>`：转成 IR 表格，三个后端就都能画出真表格。
/// `rowspan` / `colspan` 暂时只按"占位"处理——单元格内容不丢，合并留给后续。
pub fn table(raw: &str) -> Option<Table> {
    let mut head: Vec<Vec<Inline>> = Vec::new();
    let mut rows: Vec<Vec<Vec<Inline>>> = Vec::new();
    let mut align: Vec<Align> = Vec::new();
    let mut row: Option<Vec<Vec<Inline>>> = None;
    let mut cell: Option<String> = None;
    let mut in_head = false;

    for piece in pieces(raw) {
        match piece {
            Piece::Tag(tag) => {
                let Some(parsed) = parse_tag(tag) else {
                    continue;
                };
                match (parsed.closing, parsed.name.as_str()) {
                    (false, "thead") => in_head = true,
                    (true, "thead") => in_head = false,
                    (false, "tr") => row = Some(Vec::new()),
                    (true, "tr") => {
                        if let Some(done) = row.take() {
                            if in_head && head.is_empty() {
                                head = done;
                            } else {
                                rows.push(done);
                            }
                        }
                    }
                    (false, "td") | (false, "th") => {
                        cell = Some(String::new());
                        if let Some(value) = attr(parsed.raw, "align") {
                            let value = match value.to_ascii_lowercase().as_str() {
                                "center" => Align::Center,
                                "right" => Align::Right,
                                _ => Align::Left,
                            };
                            align.push(value);
                        }
                    }
                    (true, "td") | (true, "th") => {
                        if let (Some(text), Some(target)) = (cell.take(), row.as_mut()) {
                            target.push(inline_of_cell(&text));
                        }
                    }
                    _ => {}
                }
            }
            Piece::Text(text) => {
                if let Some(buffer) = cell.as_mut() {
                    buffer.push_str(text);
                }
            }
        }
    }

    if head.is_empty() && rows.is_empty() {
        return None;
    }
    let columns = head
        .len()
        .max(rows.iter().map(Vec::len).max().unwrap_or(0))
        .max(1);
    align.resize(columns, Align::None);
    if head.is_empty() {
        head = rows.remove(0);
    }
    Some(Table { align, head, rows })
}

/// 单元格内容：文字 + `<br>` 折行。单元格里的粗体/链接暂时按纯文字处理——
/// IR 表格的单元格是行内序列，套一层强调会让列宽估算与 XLSX 导出都要跟着改。
fn inline_of_cell(raw: &str) -> Vec<Inline> {
    let mut out = Vec::new();
    let mut buffer = String::new();
    for piece in pieces(raw) {
        match piece {
            Piece::Text(text) => buffer.push_str(&decode(text)),
            Piece::Tag(tag) => {
                if tag.trim().to_ascii_lowercase().starts_with("<br") {
                    if !buffer.trim().is_empty() {
                        out.push(Inline::Text(buffer.trim().to_string()));
                    }
                    buffer.clear();
                    out.push(Inline::HardBreak);
                }
            }
        }
    }
    if !buffer.trim().is_empty() {
        out.push(Inline::Text(buffer.trim().to_string()));
    }
    out
}
