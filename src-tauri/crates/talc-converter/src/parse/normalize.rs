//! 解析前的文本整形，以及块级 HTML 的落点。
//!
//! 两件事都不属于"Markdown → IR"本身，但都在事件流之外：
//! `$$` 块要先换成围栏，原始 HTML 要按白名单决定保留还是降级。

use crate::ir::{Block, Inline};

use super::html;

/// 把 `$$` 块换成 ```math 围栏。围栏里的 `$$` 与行内 `$$x$$` 都不动。
pub(super) fn normalize_math(body: &str) -> String {
    let mut out = String::with_capacity(body.len());
    let mut fence: Option<String> = None;
    let mut in_math = false;

    for line in body.split_inclusive('\n') {
        let trimmed = line.trim_end_matches(['\r', '\n']).trim();
        if let Some(marker) = fence.as_deref() {
            if trimmed.starts_with(marker) {
                fence = None;
            }
            out.push_str(line);
            continue;
        }
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            fence = Some(trimmed[..3].to_string());
            out.push_str(line);
            continue;
        }
        if trimmed == "$$" {
            if in_math {
                in_math = false;
                out.push_str("```\n");
            } else {
                in_math = true;
                out.push_str("```math\n");
            }
            continue;
        }
        out.push_str(line);
    }

    // 没闭合就按原样还回去，避免把后面整篇都变成代码块
    if in_math {
        return body.to_string();
    }
    out
}

/// 一块原始 HTML：注释与脚本丢掉；`<table>` 转成 IR 表格；
/// 其余按白名单保留——HTML 后端原样输出，Word/PDF 降级成文字，内容不丢。
pub(super) fn push_html(raw: &str, out: &mut Vec<Block>) {
    let trimmed = raw.trim();
    if trimmed.is_empty() || html::is_comment(trimmed) || html::is_dangerous(trimmed) {
        return;
    }
    if trimmed.to_ascii_lowercase().starts_with("<table") {
        if let Some(table) = html::table(trimmed) {
            out.push(Block::Table(table));
            return;
        }
    }

    let text = html::to_text(trimmed);
    let sanitized = html::sanitize(trimmed);
    // 只有结束标签（`</details>`）的块：文字是空的，但标签本身必须留下——
    // 丢掉它，`<details>` 就永远合不上，导出 HTML 里会一路折叠到文末。
    if text.is_empty() {
        if sanitized.contains("</") {
            out.push(Block::Html(sanitized));
        }
        return;
    }
    if sanitized.trim().is_empty() {
        out.push(Block::Para(vec![Inline::Text(text)]));
        return;
    }
    out.push(Block::Html(sanitized));
}
