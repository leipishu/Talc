//! 识别需要 JS 渲染的扩展块（公式 / 图表）。
//!
//! Rust 不渲染它们——KaTeX / Mermaid 是 JS 库，移植会丢字体与布局。但 Rust 可以
//! 在打开的这一次往返里把「有哪些块、源码是什么」解析出来，前端据此在空闲时段
//! 预加载模块并渲染进缓存。滚动到这些块时缓存已热，不再有首露卡顿。

use crate::model::PreparedBlock;

fn kind_of(lang: &str) -> Option<&'static str> {
    match lang.to_ascii_lowercase().as_str() {
        "math" | "latex" | "katex" | "tex" => Some("math"),
        "mermaid" | "mmd" => Some("mermaid"),
        _ => None,
    }
}

fn push(out: &mut Vec<PreparedBlock>, kind: &str, code: &str, display: bool) {
    let code = code.trim();
    if code.is_empty() {
        return;
    }
    // 同一段公式反复出现时只预渲染一次
    if out
        .iter()
        .any(|item| item.kind == kind && item.code == code && item.display == display)
    {
        return;
    }
    out.push(PreparedBlock {
        kind: kind.to_string(),
        code: code.to_string(),
        display,
    });
}

/// 扫描围栏与 `$$` 块，返回去重的预渲染清单。
pub fn prepare_blocks(text: &str) -> Vec<PreparedBlock> {
    let mut out = Vec::new();
    let lines: Vec<&str> = text.lines().collect();
    let mut index = 0;
    while index < lines.len() {
        let trimmed = lines[index].trim();

        // 围栏：```lang / ~~~lang
        let fence = trimmed
            .strip_prefix("```")
            .or_else(|| trimmed.strip_prefix("~~~"));
        if let Some(lang) = fence {
            let lang = lang.split_whitespace().next().unwrap_or("");
            if let Some(kind) = kind_of(lang) {
                let mut body = String::new();
                index += 1;
                while index < lines.len() {
                    let inner = lines[index].trim();
                    if inner.starts_with("```") || inner.starts_with("~~~") {
                        break;
                    }
                    body.push_str(lines[index]);
                    body.push('\n');
                    index += 1;
                }
                push(&mut out, kind, &body, true);
                continue;
            }
        }

        // 块公式 $$…$$：单行闭合或成对多行
        if trimmed.starts_with("$$") && trimmed.ends_with("$$") && trimmed.len() > 4 {
            push(&mut out, "math", &trimmed[2..trimmed.len() - 2], true);
        } else if trimmed == "$$" {
            let mut body = String::new();
            index += 1;
            while index < lines.len() {
                if lines[index].trim() == "$$" {
                    break;
                }
                body.push_str(lines[index]);
                body.push('\n');
                index += 1;
            }
            push(&mut out, "math", &body, true);
        } else {
            // 行内公式 $x$：只取最朴素的一对，避免把货币写法误认成公式
            let mut rest = trimmed;
            while let Some(start) = rest.find('$') {
                let after = &rest[start + 1..];
                let Some(end) = after.find('$') else { break };
                let inner = &after[..end];
                if inner.chars().any(|ch| ch.is_ascii_alphabetic()) {
                    push(&mut out, "math", inner, false);
                }
                rest = &after[end + 1..];
            }
        }
        index += 1;
    }
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_fences() {
        let text = "```mermaid\ngraph TD\n```\n\n```canvas\nrect 0 0 10 10\n```\n";
        let got = prepare_blocks(text);
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].kind, "mermaid");
    }

    #[test]
    fn recognizes_math_blocks_and_inline() {
        let text = "$x$ 与 $5\n\n$$\nE = mc^2\n$$\n";
        let got = prepare_blocks(text);
        assert_eq!(got.len(), 2);
        assert!(got.iter().any(|item| item.display));
        assert!(got.iter().any(|item| !item.display));
    }

    #[test]
    fn dedupes_repeated_formulas() {
        let text = "$x$ 然后 $x$\n";
        assert_eq!(prepare_blocks(text).len(), 1);
    }
}
