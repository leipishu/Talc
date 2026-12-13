//! `[[note]]` / `![[img.png]]` 的拆分。
//!
//! pulldown-cmark 不认识双链，会把整段当普通文本。导出时双链不该原样出现
//! 方括号，嵌入的图片则要真的变成图片——否则导出的文章里会挂着 `![[a.png]]`。

use crate::ir::{Image, Inline};

const IMAGE_EXT: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"];

pub fn split(text: &str) -> Vec<Inline> {
    let mut out = Vec::new();
    let mut rest = text;

    while let Some(open) = rest.find("[[") {
        let before = &rest[..open];
        let body_start = open + 2;
        let Some(close_rel) = rest[body_start..].find("]]") else {
            break;
        };
        let close = body_start + close_rel;
        let embed = before.ends_with('!');
        let head = if embed {
            before.get(..before.len() - 1).unwrap_or("")
        } else {
            before
        };
        if !head.is_empty() {
            out.push(Inline::Text(head.to_string()));
        }
        out.push(node(&rest[body_start..close], embed));
        rest = &rest[close + 2..];
    }

    if !rest.is_empty() {
        out.push(Inline::Text(rest.to_string()));
    }
    out
}

fn node(body: &str, embed: bool) -> Inline {
    let (target, alias) = match body.split_once('|') {
        Some((left, right)) => (left.trim(), Some(right.trim())),
        None => (body.trim(), None),
    };
    let target = target.split('#').next().unwrap_or("").trim();
    let name = target.rsplit(['/', '\\']).next().unwrap_or(target);

    if embed && is_image(name) {
        return Inline::Image(Image {
            src: target.to_string(),
            alt: alias.unwrap_or(name).to_string(),
            title: None,
        });
    }

    // 非图片嵌入（`![[另一篇]]`）不递归展开：导出不该变成整库打包
    let display = alias.unwrap_or_else(|| name.trim_end_matches(".md"));
    Inline::Text(display.to_string())
}

fn is_image(name: &str) -> bool {
    match name.rsplit_once('.') {
        Some((_, ext)) => IMAGE_EXT.contains(&ext.to_ascii_lowercase().as_str()),
        None => false,
    }
}

#[cfg(test)]
#[allow(clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn plain_wikilink_keeps_display_text() {
        let items = split("见 [[日记/2026-12-13|今天]] 一条");
        assert_eq!(crate::ir::flatten(&items), "见 今天 一条");
    }

    #[test]
    fn embed_image_becomes_image() {
        let items = split("![[assets/a.png]]");
        match &items[0] {
            Inline::Image(image) => assert_eq!(image.src, "assets/a.png"),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn heading_anchor_is_dropped() {
        let items = split("[[笔记#小节]]");
        assert_eq!(crate::ir::flatten(&items), "笔记");
    }

    #[test]
    fn unclosed_brackets_stay_text() {
        let items = split("a [[b");
        assert_eq!(crate::ir::flatten(&items), "a [[b");
    }
}
