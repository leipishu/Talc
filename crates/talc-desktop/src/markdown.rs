//! Markdown 阅读视图的块级解析与行内切分。
//!
//! WebView 版用 markdown-it 渲染 HTML；GPUI 没有 HTML 渲染器，这里把 Markdown 解析成
//! 两层结构：块（标题/段落/列表/引用/代码/分隔线）与行内片段（粗体/斜体/行内代码/链接）。
//! 渲染层按块挂到 GPUI 元素上，颜色与字号全部取 `theme.rs` 的令牌。
//!
//! 范围是有意的：只做笔记正文实际用到的语法，表格、脚注、内嵌 HTML 原样呈现。
//! 与 `talc-md` 的 HTML 渲染并存——那边给站点发布用，这边给桌面阅读用。

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Block {
    Heading {
        level: u8,
        text: String,
    },
    Paragraph {
        text: String,
    },
    /// 有序列表、层级、文本
    ListItem {
        ordered: bool,
        depth: usize,
        text: String,
    },
    Quote {
        text: String,
    },
    Code {
        lang: String,
        body: String,
    },
    Rule,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InlineStyle {
    Plain,
    Bold,
    Italic,
    Code,
    Link,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Span {
    pub text: String,
    pub style: InlineStyle,
}

/// 块级解析：一行一行扫，围栏代码块整段吞掉，其余按前缀分类。
pub fn parse_blocks(source: &str) -> Vec<Block> {
    let mut blocks = Vec::new();
    let mut lines = source.lines();

    while let Some(line) = lines.next() {
        let trimmed = line.trim();

        if trimmed.is_empty() {
            continue;
        }

        if let Some(rest) = trimmed.strip_prefix("```") {
            let lang = rest.trim().to_string();
            let mut body = Vec::new();
            for inner in lines.by_ref() {
                if inner.trim().starts_with("```") {
                    break;
                }
                body.push(inner);
            }
            blocks.push(Block::Code {
                lang,
                body: body.join("\n"),
            });
            continue;
        }

        if trimmed == "---" || trimmed == "***" {
            blocks.push(Block::Rule);
            continue;
        }

        if let Some((level, text)) = heading(trimmed) {
            blocks.push(Block::Heading {
                level,
                text: text.to_string(),
            });
            continue;
        }

        if let Some(text) = trimmed.strip_prefix("> ") {
            blocks.push(Block::Quote {
                text: text.to_string(),
            });
            continue;
        }

        if let Some((depth, ordered, text)) = list_item(line) {
            blocks.push(Block::ListItem {
                ordered,
                depth,
                text: text.to_string(),
            });
            continue;
        }

        blocks.push(Block::Paragraph {
            text: trimmed.to_string(),
        });
    }

    blocks
}

fn heading(line: &str) -> Option<(u8, &str)> {
    let hashes = line.chars().take_while(|ch| *ch == '#').count();
    if !(1..=6).contains(&hashes) {
        return None;
    }
    line[hashes..]
        .strip_prefix(' ')
        .map(|text| (hashes as u8, text))
}

fn list_item(line: &str) -> Option<(usize, bool, &str)> {
    let indent = line.len() - line.trim_start().len();
    let depth = indent / 2;
    let rest = line.trim_start();

    if let Some(text) = rest.strip_prefix("- ").or_else(|| rest.strip_prefix("* ")) {
        return Some((depth, false, text));
    }

    let digits = rest.chars().take_while(|ch| ch.is_ascii_digit()).count();
    if digits == 0 {
        return None;
    }
    let text = rest[digits..].strip_prefix(". ")?;
    Some((depth, true, text))
}

/// 行内切分：支持 `**粗**`、`*斜*`、`` `码` ``、`[文字](链接)`，其余原样。
pub fn inline_spans(text: &str) -> Vec<Span> {
    let mut spans = Vec::new();
    let mut rest = text;

    while !rest.is_empty() {
        if let Some((span, consumed)) = take_marker(rest, "**", InlineStyle::Bold)
            .or_else(|| take_marker(rest, "`", InlineStyle::Code))
            .or_else(|| take_link(rest))
            .or_else(|| take_marker(rest, "*", InlineStyle::Italic))
        {
            spans.push(span);
            rest = &rest[consumed..];
            continue;
        }

        // 没有可识别的标记：吃掉一个字符，攒下一段纯文本
        let next = rest
            .char_indices()
            .nth(1)
            .map(|(index, _)| index)
            .unwrap_or(rest.len());
        match spans.last_mut() {
            Some(last) if last.style == InlineStyle::Plain => last.text.push_str(&rest[..next]),
            _ => spans.push(Span {
                text: rest[..next].to_string(),
                style: InlineStyle::Plain,
            }),
        }
        rest = &rest[next..];
    }

    spans
}

fn take_marker(text: &str, marker: &str, style: InlineStyle) -> Option<(Span, usize)> {
    let inner = text.strip_prefix(marker)?;
    let end = inner.find(marker)?;
    if end == 0 {
        return None;
    }
    Some((
        Span {
            text: inner[..end].to_string(),
            style,
        },
        marker.len() * 2 + end,
    ))
}

fn take_link(text: &str) -> Option<(Span, usize)> {
    let inner = text.strip_prefix('[')?;
    let close = inner.find("](")?;
    let after = &inner[close + 2..];
    let end = after.find(')')?;
    Some((
        Span {
            text: inner[..close].to_string(),
            style: InlineStyle::Link,
        },
        close + 2 + end + 2,
    ))
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn parses_headings_and_paragraphs() {
        let blocks = parse_blocks("# 标题\n\n正文一段\n## 二级");
        assert_eq!(
            blocks,
            vec![
                Block::Heading {
                    level: 1,
                    text: "标题".into()
                },
                Block::Paragraph {
                    text: "正文一段".into()
                },
                Block::Heading {
                    level: 2,
                    text: "二级".into()
                },
            ]
        );
    }

    #[test]
    fn keeps_fenced_code_verbatim_and_ignores_markdown_inside() {
        let source = "前\n```rust\n# not a heading\n- not a list\n```\n后";
        let blocks = parse_blocks(source);
        assert_eq!(blocks.len(), 3);
        match &blocks[1] {
            Block::Code { lang, body } => {
                assert_eq!(lang, "rust");
                assert_eq!(body, "# not a heading\n- not a list");
            }
            other => panic!("期望代码块，得到 {other:?}"),
        }
    }

    #[test]
    fn parses_lists_quotes_and_rules() {
        let blocks = parse_blocks("- 一\n  - 二\n1. 三\n> 引用\n---");
        assert_eq!(
            blocks,
            vec![
                Block::ListItem {
                    ordered: false,
                    depth: 0,
                    text: "一".into()
                },
                Block::ListItem {
                    ordered: false,
                    depth: 1,
                    text: "二".into()
                },
                Block::ListItem {
                    ordered: true,
                    depth: 0,
                    text: "三".into()
                },
                Block::Quote {
                    text: "引用".into()
                },
                Block::Rule,
            ]
        );
    }

    #[test]
    fn unterminated_fence_still_ends_at_document_end() {
        let blocks = parse_blocks("```\ncode only");
        match &blocks[0] {
            Block::Code { body, .. } => assert_eq!(body, "code only"),
            other => panic!("期望代码块，得到 {other:?}"),
        }
    }

    #[test]
    fn splits_inline_styles() {
        let spans = inline_spans("前 **粗** 中 `码` 后 [链接](https://x.dev) 尾");
        let styles: Vec<(InlineStyle, &str)> = spans
            .iter()
            .map(|span| (span.style.clone(), span.text.as_str()))
            .collect();
        assert_eq!(
            styles,
            vec![
                (InlineStyle::Plain, "前 "),
                (InlineStyle::Bold, "粗"),
                (InlineStyle::Plain, " 中 "),
                (InlineStyle::Code, "码"),
                (InlineStyle::Plain, " 后 "),
                (InlineStyle::Link, "链接"),
                (InlineStyle::Plain, " 尾"),
            ]
        );
    }

    #[test]
    fn leaves_unmatched_markers_as_plain_text() {
        let spans = inline_spans("没有 **闭合 的粗体");
        assert_eq!(spans.len(), 1);
        assert_eq!(spans[0].style, InlineStyle::Plain);
        assert_eq!(spans[0].text, "没有 **闭合 的粗体");
    }

    #[test]
    fn bold_wins_over_italic_on_the_same_text() {
        let spans = inline_spans("**粗** 与 *斜*");
        assert!(
            spans
                .iter()
                .any(|s| s.style == InlineStyle::Bold && s.text == "粗")
        );
        assert!(
            spans
                .iter()
                .any(|s| s.style == InlineStyle::Italic && s.text == "斜")
        );
    }
}
