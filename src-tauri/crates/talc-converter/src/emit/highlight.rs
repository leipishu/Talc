//! 代码块高亮：把一段源码切成带颜色的片段。
//!
//! 三个后端共用这一份结果，颜色才不会"Word 里一个样、PDF 里另一个样"。
//! 语法与配色来自 syntect 的默认集合（typst 已经在用它，等于白捡）；
//! 主题选浅底的 InspiredGitHub——导出是打印主题，深色主题的配色在白纸上
//! 会糊成一片。

use std::sync::OnceLock;

use syntect::highlighting::{Theme, ThemeSet};
use syntect::parsing::{SyntaxReference, SyntaxSet};

/// 一个着色片段。`color` 是 `#rrggbb`；None 表示用正文色。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Span {
    pub text: String,
    pub color: Option<String>,
}

fn syntaxes() -> &'static SyntaxSet {
    static SET: OnceLock<SyntaxSet> = OnceLock::new();
    SET.get_or_init(SyntaxSet::load_defaults_newlines)
}

fn theme() -> &'static Theme {
    static THEME: OnceLock<Theme> = OnceLock::new();
    THEME.get_or_init(|| {
        let set = ThemeSet::load_defaults();
        set.themes
            .get("InspiredGitHub")
            .or_else(|| set.themes.values().next())
            .cloned()
            .unwrap_or_default()
    })
}

/// 围栏里的语言名 → syntect 的语法。认不出来就按纯文本处理，
/// 代码本身照常输出，只是没有颜色。
fn syntax_of(lang: Option<&str>) -> &'static SyntaxReference {
    let set = syntaxes();
    let found = lang.and_then(|name| {
        let name = name.trim();
        set.find_syntax_by_token(name)
            .or_else(|| set.find_syntax_by_extension(name))
            .or_else(|| set.find_syntax_by_name(name))
    });
    found.unwrap_or_else(|| set.find_syntax_plain_text())
}

fn hex(style: syntect::highlighting::Style) -> String {
    let color = style.foreground;
    format!("#{:02x}{:02x}{:02x}", color.r, color.g, color.b)
}

/// 按行切分并着色。行数与源码一致（末尾没有多余空行）。
pub fn lines(lang: Option<&str>, code: &str) -> Vec<Vec<Span>> {
    use syntect::easy::HighlightLines;
    use syntect::util::LinesWithEndings;

    let syntax = syntax_of(lang);
    let mut highlighter = HighlightLines::new(syntax, theme());
    let mut out = Vec::new();

    for line in LinesWithEndings::from(code) {
        let text = line.trim_end_matches(['\n', '\r']);
        match highlighter.highlight_line(line, syntaxes()) {
            Ok(ranges) => {
                let mut spans: Vec<Span> = Vec::new();
                for (style, piece) in ranges {
                    let piece = piece.trim_end_matches(['\n', '\r']);
                    if piece.is_empty() {
                        continue;
                    }
                    let color = Some(hex(style));
                    match spans.last_mut() {
                        Some(last) if last.color == color => last.text.push_str(piece),
                        _ => spans.push(Span {
                            text: piece.to_string(),
                            color,
                        }),
                    }
                }
                if spans.is_empty() && !text.is_empty() {
                    spans.push(Span {
                        text: text.to_string(),
                        color: None,
                    });
                }
                out.push(spans);
            }
            Err(_) => out.push(vec![Span {
                text: text.to_string(),
                color: None,
            }]),
        }
    }
    out
}

/// HTML 用：把一行行 token 拼成带 `style="color:…"` 的片段。
/// 颜色直接写进产物，单文件导出不再依赖任何主题 CSS。
pub fn html(lang: Option<&str>, code: &str) -> String {
    let mut out = String::new();
    for (index, spans) in lines(lang, code).iter().enumerate() {
        if index > 0 {
            out.push('\n');
        }
        for span in spans {
            match &span.color {
                Some(color) => out.push_str(&format!(
                    "<span style=\"color:{color}\">{}</span>",
                    crate::emit::html_util::escape(&span.text)
                )),
                None => out.push_str(&crate::emit::html_util::escape(&span.text)),
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rust_gets_colours() {
        let lines = lines(Some("rust"), "fn main() {}\n");
        assert_eq!(lines.len(), 1);
        assert!(lines[0].iter().any(|span| span.color.is_some()));
        assert!(lines[0]
            .iter()
            .map(|span| span.text.as_str())
            .collect::<String>()
            .contains("fn"));
    }

    #[test]
    fn unknown_language_falls_back_to_plain_text() {
        let lines = lines(Some("nosuchlang"), "plain text\n");
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0][0].text, "plain text");
    }
}
