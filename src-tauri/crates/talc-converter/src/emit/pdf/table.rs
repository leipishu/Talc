//! 表格：列宽、对齐、表头底色，以及 `rowspan` / `colspan`。
//!
//! 合并信息翻译成 Typst 的 `table.cell(colspan:, rowspan:)`；被覆盖的格子
//! 直接不输出——Typst 自己按跨行跨列占位。

use crate::ir::{Align, CellSpan, Table};

use super::markup::Ctx;
use super::text::column_fractions;

pub(super) fn render(ctx: &mut Ctx, table: &Table) -> String {
        let columns = table.columns();
        let align: Vec<&str> = (0..columns)
            .map(
                |index| match table.align.get(index).copied().unwrap_or(Align::None) {
                    Align::Center => "center",
                    Align::Right => "right",
                    _ => "left",
                },
            )
            .collect();
        let widths: Vec<String> = column_fractions(table, columns);
        let stroke = format!(
            "(x: 0.5pt + rgb(\"{0}\"), y: 0.5pt + rgb(\"{0}\"))",
            ctx.theme.stroke.css()
        );

        let mut out = format!(
            "#table(columns: ({}), align: ({}), stroke: {stroke}, inset: (x: 7pt, y: 5pt),\n",
            widths.join(", "),
            align.join(", ")
        );
        if !table.head.is_empty() {
            let mut header = String::from("  table.header(");
            for index in 0..columns {
                header.push_str(&ctx.cell(table, 0, index, true));
            }
            header.push_str("),\n");
            out.push_str(&header);
        }
        for row in 0..table.rows.len() {
            for index in 0..columns {
                out.push_str(&ctx.cell(table, row + 1, index, false));
            }
        }
    out.push_str(")\n");
    out
}

impl Ctx<'_> {
    /// 一个单元格。合并信息翻译成 Typst 的 `colspan` / `rowspan`；
    /// 被覆盖的格子（`spans` 里是 None）直接不输出——Typst 自己按跨行跨列占位。
    pub(super) fn cell(&mut self, table: &Table, row: usize, col: usize, header: bool) -> String {
        // markdown 表格没有合并信息：每一格都是 1×1
        let span = if table.spans.is_empty() {
            Some(CellSpan {
                rowspan: 1,
                colspan: 1,
            })
        } else {
            table
                .spans
                .get(row)
                .and_then(|line| line.get(col))
                .copied()
                .flatten()
        };
        let Some(span) = span else {
            return String::new();
        };

        let inlines: &[crate::ir::Inline] = if header {
            table.head.get(col).map(Vec::as_slice).unwrap_or(&[])
        } else {
            table
                .rows
                .get(row - 1)
                .and_then(|line| line.get(col))
                .map(Vec::as_slice)
                .unwrap_or(&[])
        };
        let body = self.inlines(inlines);

        let mut args = String::new();
        if span.colspan > 1 {
            args.push_str(&format!("colspan: {}, ", span.colspan));
        }
        if span.rowspan > 1 {
            args.push_str(&format!("rowspan: {}, ", span.rowspan));
        }
        if header {
            args.push_str(&format!(
                "fill: rgb(\"{}\"), inset: (x: 7pt, y: 5pt), ",
                self.theme.inset.css()
            ));
        }
        if header {
            format!("table.cell({args})[#text(weight: \"bold\")[{body}]], ")
        } else {
            format!("table.cell({args})[{body}], ")
        }
    }
}

