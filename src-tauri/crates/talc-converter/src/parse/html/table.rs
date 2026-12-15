//! `<table>` 块 → IR 表格。
//!
//! 三个后端都要能画表格，所以 HTML 表格在解析阶段就折成 IR，而不是原样透传。
//! `rowspan` / `colspan` 也在这里摊平成网格：IR 用"每格一个 span + 被覆盖的位置
//! 留 None"表示合并，三个后端各自翻译（Word 的 gridSpan/vMerge、HTML 的 rowspan/colspan、
//! colspan/rowspan、Excel 的合并区域）。

use super::{attr, decode, pieces, tag as parse_tag, Piece};
use crate::ir::{Align, CellSpan, Inline, Table};

/// 摊平后的表格：每行的行内内容 + 合并信息。
type Grid = (Vec<Vec<Vec<Inline>>>, Vec<Vec<Option<CellSpan>>>);

/// 一个格子（内容 + 合并信息），None 表示这一格是空的/被覆盖。
type Slot = Option<(Vec<Inline>, CellSpan)>;

/// 单元格内容 + 它跨几行几列。
struct Cell {
    inlines: Vec<Inline>,
    span: CellSpan,
}

/// 块级 HTML 里的 `<table>`：转成 IR 表格，三个后端就都能画出真表格。
pub fn table(raw: &str) -> Option<Table> {
    let mut head: Vec<Cell> = Vec::new();
    let mut rows: Vec<Vec<Cell>> = Vec::new();
    let mut align: Vec<Align> = Vec::new();
    let mut row: Option<Vec<Cell>> = None;
    let mut cell: Option<(String, CellSpan)> = None;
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
                        cell = Some((String::new(), span_of(parsed.raw)));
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
                        if let (Some((text, span)), Some(target)) = (cell.take(), row.as_mut()) {
                            target.push(Cell {
                                inlines: inline_of_cell(&text),
                                span,
                            });
                        }
                    }
                    _ => {}
                }
            }
            Piece::Text(text) => {
                if let Some((buffer, _)) = cell.as_mut() {
                    buffer.push_str(text);
                }
            }
        }
    }

    if head.is_empty() && rows.is_empty() {
        return None;
    }

    let mut grid = vec![head];
    grid.append(&mut rows);
    let (rows_out, spans) = layout(grid);
    let mut rows_out = rows_out;
    let head = if rows_out.is_empty() {
        Vec::new()
    } else {
        rows_out.remove(0)
    };

    let columns = head
        .len()
        .max(rows_out.iter().map(Vec::len).max().unwrap_or(0))
        .max(1);
    align.resize(columns, Align::None);
    Some(Table {
        align,
        head,
        rows: rows_out,
        spans,
    })
}

/// `rowspan` / `colspan`：缺省 1，上限 20（防止一个手滑的数字把表格撑爆）。
fn span_of(raw: &str) -> CellSpan {
    let read = |name: &str| {
        attr(raw, name)
            .and_then(|value| value.trim().parse::<usize>().ok())
            .filter(|value| *value >= 1)
            .map(|value| value.min(20))
            .unwrap_or(1)
    };
    CellSpan {
        rowspan: read("rowspan"),
        colspan: read("colspan"),
    }
}

/// 把"每行有几个格子"摊平成网格：被覆盖的位置留 `None`。
///
/// 先算总列数，再铺一张 `rows × columns` 的空网格，最后把每个格子按
/// `rowspan` / `colspan` 放进去。上一行有跨行格时，下一行的第一个格子
/// 在网格里是第 2 列——先有网格再落格，这类偏移就不会算错。
fn layout(grid: Vec<Vec<Cell>>) -> Grid {
    let rows = grid.len();
    let columns = grid
        .iter()
        .map(|cells| cells.iter().map(|cell| cell.span.colspan).sum::<usize>())
        .max()
        .unwrap_or(0);

    let mut slots: Vec<Vec<Slot>> = vec![vec![None; columns]; rows];
    let mut taken: Vec<Vec<bool>> = vec![vec![false; columns]; rows];

    for (row, cells) in grid.into_iter().enumerate() {
        let mut col = 0;
        for cell in cells {
            while col < columns && taken[row][col] {
                col += 1;
            }
            if col >= columns {
                break;
            }
            for dr in 0..cell.span.rowspan {
                for dc in 0..cell.span.colspan {
                    let (r, c) = (row + dr, col + dc);
                    if r < rows && c < columns {
                        taken[r][c] = true;
                    }
                }
            }
            slots[row][col] = Some((cell.inlines, cell.span));
            col += cell.span.colspan;
        }
    }

    let mut texts: Vec<Vec<Vec<Inline>>> = Vec::with_capacity(rows);
    let mut spans: Vec<Vec<Option<CellSpan>>> = Vec::with_capacity(rows);
    for row in slots {
        let mut line_texts = Vec::with_capacity(columns);
        let mut line_spans = Vec::with_capacity(columns);
        for slot in row {
            match slot {
                Some((inlines, span)) => {
                    line_texts.push(inlines);
                    line_spans.push(Some(span));
                }
                // 被上面或左边的格子覆盖：内容为空、span 为 None（渲染时跳过）
                None => {
                    line_texts.push(Vec::new());
                    line_spans.push(None);
                }
            }
        }
        texts.push(line_texts);
        spans.push(line_spans);
    }
    (texts, spans)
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
