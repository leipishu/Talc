//! 行内标签 → IR。

use super::attr;
use crate::ir::{Image, Inline};

/// 行内 HTML 标签 → IR。返回 `None` 表示"这个标签不认识，只丢标签"。
pub fn wrap(name: &str, raw: &str, children: Vec<Inline>) -> Option<Inline> {
    let inline = match name {
        "b" | "strong" => Inline::Strong(children),
        "i" | "em" => Inline::Emph(children),
        "s" | "del" | "strike" => Inline::Strike(children),
        "u" => Inline::Underline(children),
        "mark" => Inline::Mark(children),
        "sub" => Inline::Sub(children),
        "sup" => Inline::Sup(children),
        "kbd" | "code" => Inline::Code(crate::ir::flatten(&children)),
        "a" => {
            let href = attr(raw, "href").unwrap_or_default();
            if href.is_empty() {
                return None;
            }
            Inline::Link {
                href: href.to_string(),
                children,
            }
        }
        _ => return None,
    };
    Some(inline)
}

/// `<img>` 是空元素，单独一条路。
pub fn image(raw: &str) -> Option<Inline> {
    let src = attr(raw, "src")?;
    if src.trim().is_empty() {
        return None;
    }
    Some(Inline::Image(Image {
        src: src.to_string(),
        alt: attr(raw, "alt").unwrap_or_default().to_string(),
        title: attr(raw, "title").map(str::to_string),
    }))
}
