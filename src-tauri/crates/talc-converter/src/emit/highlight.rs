//! 代码块高亮：前端用 highlight.js 算好逐行片段，后端只负责按片段着色。
//!
//! 这样三个后端共用同一份结果，也省掉 Rust 侧整套语法/主题数据（syntect +
//! two-face 会把 exe 撑大几 MB）。前端没给片段时退化为纯文本。

use crate::api::CodeSpan;
use crate::theme::Theme;

use super::html_util::escape;

/// 行与源码一致（末尾单个换行不算额外空行）。
fn plain_lines(text: &str) -> Vec<Vec<CodeSpan>> {
    if text.is_empty() {
        return Vec::new();
    }
    let body = text.strip_suffix('\n').unwrap_or(text);
    body.split('\n')
        .map(|line| {
            let line = line.trim_end_matches('\r');
            if line.is_empty() {
                Vec::new()
            } else {
                vec![CodeSpan {
                    text: line.to_string(),
                    color: None,
                }]
            }
        })
        .collect()
}

pub fn lines(spans: Option<&[Vec<CodeSpan>]>, text: &str) -> Vec<Vec<CodeSpan>> {
    match spans {
        Some(lines) if !lines.is_empty() => lines.to_vec(),
        _ => plain_lines(text),
    }
}

/// 前端没给高亮片段时，diff / patch 仍要能看出增删行。
/// 只认语言和行首符号，颜色取主题的 diff 色板。
pub fn diff_lines(
    lang: Option<&str>,
    text: &str,
    added: &str,
    removed: &str,
) -> Option<Vec<Vec<CodeSpan>>> {
    let lang = lang?.trim().to_ascii_lowercase();
    if lang != "diff" && lang != "patch" {
        return None;
    }
    let mut rows = plain_lines(text);
    for row in &mut rows {
        let Some(first) = row.first() else { continue };
        let color = if first.text.starts_with("+++") || first.text.starts_with("---") {
            None
        } else if first.text.starts_with('+') {
            Some(added)
        } else if first.text.starts_with('-') {
            Some(removed)
        } else {
            None
        };
        if let Some(color) = color {
            for span in row {
                span.color = Some(color.to_string());
            }
        }
    }
    Some(rows)
}

pub fn has_color(spans: Option<&[Vec<CodeSpan>]>) -> bool {
    spans.is_some_and(|rows| {
        rows.iter().flatten().any(|span| {
            span.color
                .as_deref()
                .and_then(|value| color(Some(value)))
                .is_some()
        })
    })
}

pub fn diff_colors(theme: &Theme) -> (&'static str, &'static str) {
    if theme.paper.r < 0x80 {
        ("#93b29a", "#e06c75")
    } else {
        ("#3f8f4a", "#d70015")
    }
}

/// HTML/PDF 代码块：优先用前端高亮片段；缺失时给 diff / patch 补红绿行。
pub fn html_code(
    theme: &Theme,
    lang: Option<&str>,
    text: &str,
    spans: Option<&[Vec<CodeSpan>]>,
) -> String {
    let fallback = if has_color(spans) {
        None
    } else {
        let (added, removed) = diff_colors(theme);
        diff_lines(lang, text, added, removed)
    };
    html_lines(spans.or(fallback.as_deref()), text)
}

/// 校验 `#rrggbb` 形式，避免把前端传回的颜色原样拼进样式/XML。
pub fn color(value: Option<&str>) -> Option<String> {
    let raw = value?.trim();
    let hex = raw.strip_prefix('#').unwrap_or(raw);
    if hex.len() == 6 && hex.chars().all(|ch| ch.is_ascii_hexdigit()) {
        Some(format!("#{}", hex.to_ascii_lowercase()))
    } else {
        None
    }
}

/// PDF 用：每行单独成块，给 Chromium 明确的跨页断点。
///
/// 单个 `<pre>` 里的裸换行在打印时容易被当成一整块；每行包一层块级 span 后，
/// 页可以从行间切开，`break-inside:avoid` 又保证一行不会被劈成两半。
pub fn html_lines(spans: Option<&[Vec<CodeSpan>]>, text: &str) -> String {
    html_with_line_wrap(spans, text, true)
}

fn html_with_line_wrap(spans: Option<&[Vec<CodeSpan>]>, text: &str, wrap_lines: bool) -> String {
    let mut out = String::new();
    for (index, line) in lines(spans, text).iter().enumerate() {
        if wrap_lines {
            out.push_str("<span style=\"display:block;break-inside:avoid\">");
        } else if index > 0 {
            out.push('\n');
        }
        if line.is_empty() && wrap_lines {
            out.push_str("<br>");
        }
        for span in line {
            let body = escape(&span.text);
            match color(span.color.as_deref()) {
                Some(color) => {
                    out.push_str(&format!("<span style=\"color:{color}\">{body}</span>"))
                }
                None => out.push_str(&body),
            }
        }
        if wrap_lines {
            out.push_str("</span>");
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn span(text: &str, color: Option<&str>) -> CodeSpan {
        CodeSpan {
            text: text.into(),
            color: color.map(str::to_string),
        }
    }

    #[test]
    fn plain_text_splits_lines() {
        let lines = lines(None, "fn main() {\n}\n");
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0][0].text, "fn main() {");
        assert_eq!(lines[1][0].text, "}");
    }

    #[test]
    fn uses_frontend_spans_and_validates_color() {
        let spans = vec![vec![
            span("fn", Some("#cf222e")),
            span(" main", Some("bad")),
        ]];
        let html = html_with_line_wrap(Some(&spans), "fn main", false);
        assert_eq!(html, "<span style=\"color:#cf222e\">fn</span> main");
    }

    #[test]
    #[allow(clippy::unwrap_used)]
    fn diff_fallback_colors_added_and_removed_lines() {
        let rows = diff_lines(Some("diff"), "- old\n+ new\n  ctx\n", "#0f0", "#f00").unwrap();
        assert_eq!(rows[0][0].color.as_deref(), Some("#f00"));
        assert_eq!(rows[1][0].color.as_deref(), Some("#0f0"));
        assert_eq!(rows[2][0].color, None);
        assert!(diff_lines(Some("rust"), "- old", "#0f0", "#f00").is_none());
    }

    #[test]
    fn print_lines_are_blocks_without_extra_breaks() {
        let html = html_lines(None, "a\n\nb\n");
        assert_eq!(
            html,
            concat!(
                "<span style=\"display:block;break-inside:avoid\">a</span>",
                "<span style=\"display:block;break-inside:avoid\"><br></span>",
                "<span style=\"display:block;break-inside:avoid\">b</span>",
            )
        );
        assert!(!html.contains('\n'));
    }
}
