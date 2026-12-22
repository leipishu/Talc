//! HTML 后端的零碎工具：转义、对齐、链接白名单、SVG 预处理。
//!
//! 单独成文件是因为 `html.rs` 已经贴着 400 行的棘轮。

use crate::ir::Align;

pub(super) fn file_stem(path: &str) -> Option<String> {
    std::path::Path::new(path)
        .file_stem()
        .and_then(|value| value.to_str())
        .map(str::to_string)
}

pub(super) fn align_attr(align: Align) -> String {
    match align {
        Align::None => String::new(),
        Align::Left => " style=\"text-align:left\"".into(),
        Align::Center => " style=\"text-align:center\"".into(),
        Align::Right => " style=\"text-align:right\"".into(),
    }
}

pub(super) fn safe_href(href: &str) -> bool {
    let lower = href.to_ascii_lowercase();
    lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("mailto:")
        || lower.starts_with('#')
        || !lower.contains(':')
}

/// KaTeX 与 mermaid 的产物可能带 XML 声明，内联进 HTML 前要摘掉。
pub(super) fn strip_xml_header(svg: &str) -> String {
    let trimmed = svg.trim_start();
    if let Some(rest) = trimmed.strip_prefix("<?xml") {
        if let Some(end) = rest.find("?>") {
            return rest[end + 2..].trim_start().to_string();
        }
    }
    trimmed.to_string()
}

pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 8);
    for ch in text.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

/// 脚注列表：编号按定义顺序，正文由收集阶段填好。
pub(super) fn footnote_section(footnotes: &[(String, String)]) -> String {
    if footnotes.is_empty() {
        return String::new();
    }
    let mut out = String::from("<section class=\"footnotes\">\n<ol>\n");
    for (index, (_, body)) in footnotes.iter().enumerate() {
        out.push_str(&format!("<li id=\"fn-{}\">{body}</li>\n", index + 1));
    }
    out.push_str("</ol>\n</section>\n");
    out
}

/// 目录：取 1–3 级标题，少于两条就不显示。
pub(super) fn toc(headings: &[(u8, String, String)]) -> String {
    let items: Vec<&(u8, String, String)> = headings
        .iter()
        .filter(|(level, _, _)| *level <= 3)
        .collect();
    if items.len() < 2 {
        return String::new();
    }
    let mut out = String::from("<nav class=\"toc\">\n<ol>\n");
    for (level, id, text) in items {
        out.push_str(&format!(
            "<li class=\"toc__l{level}\"><a href=\"#{id}\">{}</a></li>\n",
            escape(text)
        ));
    }
    out.push_str("</ol>\n</nav>\n");
    out
}
