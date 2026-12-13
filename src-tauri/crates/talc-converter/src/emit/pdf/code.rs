//! 代码块：底色 + 语言标签 + 逐 token 着色。
//!
//! 不用 `#raw(.., lang: ..)`：Typst 的语法高亮会把 token 之间的空格吃掉
//! （`fn main` 变成 `fnmain`），代码直接读不了。这里自己拼：
//!   - 每个 token 走 `#text(lit(..), fill: ..)`，字符串实参不解析排版标记；
//!   - 空格换成 `#h(0.55em)`，缩进才不会被 markup 折成一个空格；
//!   - 行尾 `\\` 强制换行。

use crate::theme::Theme;

use super::text::quoted;
use crate::emit::highlight;

pub(super) fn block(theme: &Theme, lang: Option<&str>, text: &str) -> String {
    let mut body = String::new();
    if let Some(lang) = lang {
        // 标签自成一行：`\\` 是 Typst 的强制换行，单写 `\n` 只会变成空格
        body.push_str(&format!(
            "#text(lit({}), size: 7.5pt, fill: rgb(\"{}\"))\\\n",
            quoted(lang),
            theme.muted.css()
        ));
    }
    for (index, spans) in highlight::lines(lang, text).iter().enumerate() {
        if index > 0 {
            body.push_str("\\\n");
        }
        for span in spans {
            let color = span.color.clone().unwrap_or_else(|| theme.ink.css());
            push_text(&mut body, &span.text, &color);
        }
    }
    format!(
        "#block(width: 100%, fill: rgb(\"{}\"), radius: 4pt, inset: 10pt, above: 1em, below: 1em)[\
#text(font: \"consolas\", size: {:.1}pt)[{body}]]\n",
        theme.inset.css(),
        theme.code_pt,
    )
}

/// 代码里的一段文字：空格单独换成水平间距，其余走字符串实参。
fn push_text(out: &mut String, text: &str, color: &str) {
    for (index, piece) in text.split(' ').enumerate() {
        if index > 0 {
            out.push_str("#h(0.55em)");
        }
        if piece.is_empty() {
            continue;
        }
        out.push_str(&format!(
            "#text(lit({}), fill: rgb(\"{color}\"))",
            quoted(piece)
        ));
    }
}
