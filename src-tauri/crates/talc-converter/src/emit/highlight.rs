//! 代码块高亮：前端用 highlight.js 算好逐行片段，后端只负责按片段着色。
//!
//! 这样三个后端共用同一份结果，也省掉 Rust 侧整套语法/主题数据（syntect +
//! two-face 会把 exe 撑大几 MB）。前端没给片段时退化为纯文本。

use crate::api::CodeSpan;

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
