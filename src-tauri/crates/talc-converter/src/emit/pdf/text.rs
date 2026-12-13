//! 文本与度量的小工具：字符串字面量、链接白名单、图片宽度、列宽权重。

use crate::ir::{Inline, Table};

/// 文本 → `#lit("...")`。只处理字符串里的引号与反斜杠，其余字符原样。
pub(super) fn lit(text: &str) -> String {
    format!("#lit({})", quoted(text))
}

/// 只给字符串字面量：用在 `#raw(...)`、`#link(...)` 这类代码位置。
pub(super) fn quoted(text: &str) -> String {
    let escaped = text.replace('\\', "\\\\").replace('"', "\\\"");
    format!("\"{escaped}\"")
}

pub(super) fn is_external(href: &str) -> bool {
    let lower = href.to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")
}

pub(super) fn image_px(bytes: &[u8]) -> Option<u32> {
    image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .ok()?
        .into_dimensions()
        .ok()
        .map(|(width, _)| width)
}

/// 列宽：按内容长度给 `1fr` 的权重，至少 0.8fr。
pub(super) fn column_fractions(table: &Table, columns: usize) -> Vec<String> {
    let mut weights = vec![1.0_f32; columns];
    let mut weigh = |cells: &[Vec<Inline>]| {
        for (index, cell) in cells.iter().enumerate().take(columns) {
            let text = crate::ir::flatten(cell);
            let width = text
                .chars()
                .map(|ch| if ch.is_ascii() { 0.6 } else { 1.0 })
                .sum::<f32>()
                .max(4.0);
            weights[index] = weights[index].max(width);
        }
    };
    weigh(&table.head);
    for row in &table.rows {
        weigh(row);
    }
    weights
        .iter()
        .map(|weight| format!("{:.2}fr", weight.max(4.0)))
        .collect()
}

#[cfg(test)]
#[allow(clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn text_is_quoted_not_escaped() {
        assert_eq!(lit("a*b_c#d"), "#lit(\"a*b_c#d\")");
        assert_eq!(lit("say \"hi\""), "#lit(\"say \\\"hi\\\"\")");
    }

    #[test]
    fn columns_are_fractions() {
        use crate::ir::Align;
        let table = Table {
            align: vec![Align::None],
            head: vec![vec![Inline::Text("abc".into())]],
            rows: Vec::new(),
            spans: Vec::new(),
        };
        let out = column_fractions(&table, 1);
        assert_eq!(out, vec!["4.00fr".to_string()]);
    }
}
