//! 正文里的原始 HTML。
//!
//! ADR-0002 的结论是"预览不执行脚本"，不是"正文里的 HTML 一律丢掉"。这两种
//! 做法都会让 `<b>粗体</b>`、`<kbd>Ctrl</kbd>`、`<details>` 这类**排版**标记
//! 在导出里变成一堆尖括号，或者更糟——像以前那样，一个 HTML 注释块就把后面
//! 整篇文章吞掉（`End(HtmlBlock)` 被当成外层容器的结束）。
//!
//! 这里只做白名单翻译：
//!   - 行内标签映射成 IR 里的强调 / 下划线 / 上下标 / 代码 / 链接 / 图片；
//!   - 块级 HTML 保留成 `Block::Html`（HTML 后端原样输出，Word/PDF 降级成文字）；
//!   - 注释整段丢弃；
//!   - 未知标签只丢标签、保留里面的文字。

use crate::ir::{Align, Image, Inline, Table};

/// 一个 HTML 标签的解析结果。只覆盖正文里会出现的那一小撮写法。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tag<'a> {
    pub name: String,
    pub closing: bool,
    pub self_closing: bool,
    pub raw: &'a str,
}

/// `raw` 是 `<b>`、`</b>`、`<br/>`、`<a href="x">` 这样的单标签。
pub fn tag(raw: &str) -> Option<Tag<'_>> {
    let trimmed = raw.trim();
    if !trimmed.starts_with('<') || !trimmed.ends_with('>') {
        return None;
    }
    let mut inner = &trimmed[1..trimmed.len() - 1];
    let closing = inner.starts_with('/');
    if closing {
        inner = &inner[1..];
    }
    let self_closing = inner.ends_with('/');
    if self_closing {
        inner = &inner[..inner.len() - 1];
    }
    let name = inner
        .split(|ch: char| ch.is_whitespace() || ch == '/' || ch == '>')
        .next()?
        .trim();
    if name.is_empty() || !name.chars().all(|ch| ch.is_ascii_alphanumeric()) {
        return None;
    }
    // 标签名大小写不敏感：`<B>` 与 `<b>` 是同一个东西
    Some(Tag {
        name: name.to_ascii_lowercase(),
        closing,
        self_closing,
        raw: trimmed,
    })
}

/// 取属性值。支持 `name="v"`、`name='v'`、`name=v` 三种写法。
pub fn attr<'a>(raw: &'a str, name: &str) -> Option<&'a str> {
    let lower = raw.to_ascii_lowercase();
    let mut from = 0;
    while let Some(found) = lower[from..].find(name) {
        let start = from + found;
        // 必须是完整的属性名：前面是空白，后面是 `=`
        let before_ok = start == 0
            || raw[..start]
                .chars()
                .next_back()
                .is_some_and(|ch| ch.is_whitespace() || ch == '<');
        let rest = &raw[start + name.len()..];
        let rest_trimmed = rest.trim_start();
        if before_ok && rest_trimmed.starts_with('=') {
            let value = rest_trimmed[1..].trim_start();
            let quote = value.chars().next()?;
            if quote == '"' || quote == '\'' {
                let body = &value[1..];
                let end = body.find(quote)?;
                return Some(&body[..end]);
            }
            let end = value
                .find(|ch: char| ch.is_whitespace() || ch == '>' || ch == '/')
                .unwrap_or(value.len());
            return Some(&value[..end]);
        }
        from = start + name.len();
        if from >= lower.len() {
            break;
        }
    }
    None
}

pub fn is_comment(raw: &str) -> bool {
    let trimmed = raw.trim_start();
    trimmed.starts_with("<!--") || trimmed.starts_with("<!") || trimmed.starts_with("<?")
}

/// 这个标签要不要整段丢掉（连同内容）。
pub fn is_dangerous(raw: &str) -> bool {
    let lower = raw.to_ascii_lowercase();
    [
        "<script", "<style", "<iframe", "<object", "<embed", "<link", "<meta",
    ]
    .iter()
    .any(|needle| lower.trim_start().starts_with(needle))
}

/// 把一块 HTML 拆成"标签 / 文本"片段。
pub fn pieces(raw: &str) -> Vec<Piece<'_>> {
    let mut out = Vec::new();
    let bytes = raw.as_bytes();
    let mut at = 0;
    while at < raw.len() {
        if bytes[at] == b'<' {
            let end = raw[at..].find('>').map(|offset| at + offset + 1);
            match end {
                Some(end) => {
                    out.push(Piece::Tag(&raw[at..end]));
                    at = end;
                }
                None => {
                    out.push(Piece::Text(&raw[at..]));
                    break;
                }
            }
        } else {
            let end = raw[at..]
                .find('<')
                .map(|offset| at + offset)
                .unwrap_or(raw.len());
            out.push(Piece::Text(&raw[at..end]));
            at = end;
        }
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Piece<'a> {
    Tag(&'a str),
    Text(&'a str),
}

/// 把标签与注释都去掉，只留文字。`<br>` 与块级标签折成换行。
pub fn to_text(raw: &str) -> String {
    let mut out = String::new();
    for piece in pieces(raw) {
        match piece {
            Piece::Text(text) => out.push_str(&decode(text)),
            Piece::Tag(tag) => {
                let lower = tag.trim().to_ascii_lowercase();
                if lower.starts_with("<br")
                    || lower.starts_with("</p")
                    || lower.starts_with("</div")
                {
                    out.push('\n');
                }
            }
        }
    }
    out.trim().to_string()
}

/// 常见实体。正文里的 `&amp;` 之类不还原，Word 里会原样显示成 `&amp;`。
pub fn decode(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        let tail = &rest[at..];
        let end = tail.find(';').filter(|end| *end <= 12);
        match end {
            Some(end) => {
                let name = &tail[1..end];
                let decoded = match name {
                    "amp" => Some('&'),
                    "lt" => Some('<'),
                    "gt" => Some('>'),
                    "quot" => Some('"'),
                    "apos" => Some('\''),
                    "nbsp" => Some('\u{a0}'),
                    "copy" => Some('©'),
                    "reg" => Some('®'),
                    "hellip" => Some('…'),
                    "mdash" => Some('—'),
                    "ndash" => Some('–'),
                    _ => None,
                };
                match decoded {
                    Some(ch) => {
                        out.push(ch);
                        rest = &tail[end + 1..];
                    }
                    None => {
                        // 数字实体：`&#123;` / `&#x1F600;`
                        let numeric = name.strip_prefix('#').and_then(|body| {
                            if let Some(hex) = body.strip_prefix('x') {
                                u32::from_str_radix(hex, 16).ok()
                            } else {
                                body.parse::<u32>().ok()
                            }
                        });
                        match numeric.and_then(char::from_u32) {
                            Some(ch) => {
                                out.push(ch);
                                rest = &tail[end + 1..];
                            }
                            None => {
                                out.push('&');
                                rest = &tail[1..];
                            }
                        }
                    }
                }
            }
            None => {
                out.push('&');
                rest = &tail[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// 块级 HTML 里的 `<table>`：转成 IR 表格，三个后端就都能画出真表格。
/// `rowspan` / `colspan` 暂时只按"占位"处理——单元格内容不丢，合并留给后续。
pub fn table(raw: &str) -> Option<Table> {
    let mut head: Vec<Vec<Inline>> = Vec::new();
    let mut rows: Vec<Vec<Vec<Inline>>> = Vec::new();
    let mut align: Vec<Align> = Vec::new();
    let mut row: Option<Vec<Vec<Inline>>> = None;
    let mut cell: Option<String> = None;
    let mut in_head = false;

    for piece in pieces(raw) {
        match piece {
            Piece::Tag(tag) => {
                let Some(parsed) = self::tag(tag) else {
                    continue;
                };
                match (parsed.closing, parsed.name.as_str()) {
                    (false, "thead") => in_head = true,
                    (true, "thead") => in_head = false,
                    (false, "tr") => row = Some(Vec::new()),
                    (true, "tr") => {
                        if let Some(done) = row.take() {
                            if in_head && head.is_empty() {
                                head = done;
                            } else {
                                rows.push(done);
                            }
                        }
                    }
                    (false, "td") | (false, "th") => {
                        cell = Some(String::new());
                        if let Some(value) = attr(parsed.raw, "align") {
                            let value = match value.to_ascii_lowercase().as_str() {
                                "center" => Align::Center,
                                "right" => Align::Right,
                                _ => Align::Left,
                            };
                            align.push(value);
                        }
                    }
                    (true, "td") | (true, "th") => {
                        if let (Some(text), Some(target)) = (cell.take(), row.as_mut()) {
                            target.push(inline_of_cell(&text));
                        }
                    }
                    _ => {}
                }
            }
            Piece::Text(text) => {
                if let Some(buffer) = cell.as_mut() {
                    buffer.push_str(text);
                }
            }
        }
    }

    if head.is_empty() && rows.is_empty() {
        return None;
    }
    let columns = head
        .len()
        .max(rows.iter().map(Vec::len).max().unwrap_or(0))
        .max(1);
    align.resize(columns, Align::None);
    if head.is_empty() {
        head = rows.remove(0);
    }
    Some(Table { align, head, rows })
}

fn inline_of_cell(raw: &str) -> Vec<Inline> {
    let mut out = Vec::new();
    let mut buffer = String::new();
    for piece in pieces(raw) {
        match piece {
            Piece::Text(text) => buffer.push_str(&decode(text)),
            Piece::Tag(tag) => {
                let lower = tag.trim().to_ascii_lowercase();
                if lower.starts_with("<br") {
                    if !buffer.trim().is_empty() {
                        out.push(Inline::Text(buffer.trim().to_string()));
                    }
                    buffer.clear();
                    out.push(Inline::HardBreak);
                }
            }
        }
    }
    if !buffer.trim().is_empty() {
        out.push(Inline::Text(buffer.trim().to_string()));
    }
    out
}

/// 块级 HTML 只保留白名单里的标签与属性。
///
/// 导出产物是"能直接双击打开的单文件"，把笔记里的 `<script>`、`onclick=` 原样
/// 带进去等于给每个产物留一个执行入口。这里按标签重建，属性只认排版相关的几个。
pub fn sanitize(raw: &str) -> String {
    const TAGS: &[&str] = &[
        "details",
        "summary",
        "div",
        "span",
        "p",
        "br",
        "hr",
        "table",
        "thead",
        "tbody",
        "tfoot",
        "tr",
        "th",
        "td",
        "caption",
        "colgroup",
        "col",
        "kbd",
        "mark",
        "sub",
        "sup",
        "b",
        "strong",
        "i",
        "em",
        "u",
        "s",
        "del",
        "code",
        "a",
        "img",
        "blockquote",
        "ul",
        "ol",
        "li",
    ];
    const ATTRS: &[&str] = &[
        "rowspan", "colspan", "align", "href", "src", "alt", "title", "width", "height", "class",
    ];

    let mut out = String::new();
    for piece in pieces(raw) {
        match piece {
            Piece::Text(text) => out.push_str(text),
            Piece::Tag(tag) => {
                if is_comment(tag) || is_dangerous(tag) {
                    continue;
                }
                let Some(parsed) = self::tag(tag) else {
                    continue;
                };
                if !TAGS.contains(&parsed.name.as_str()) {
                    continue;
                }
                if parsed.closing {
                    out.push_str(&format!("</{}>", parsed.name));
                    continue;
                }
                let mut rebuilt = format!("<{}", parsed.name);
                for name in ATTRS {
                    let Some(value) = attr(parsed.raw, name) else {
                        continue;
                    };
                    if !safe_value(name, value) {
                        continue;
                    }
                    rebuilt.push_str(&format!(" {}=\"{}\"", name, value.replace('"', "&quot;")));
                }
                rebuilt.push('>');
                out.push_str(&rebuilt);
            }
        }
    }
    out
}

/// 属性值里的协议白名单。`javascript:` 这类一律丢掉。
fn safe_value(name: &str, value: &str) -> bool {
    if name != "href" && name != "src" {
        return true;
    }
    let lower = value.trim().to_ascii_lowercase();
    if lower.starts_with("data:") {
        return name == "src" && lower.starts_with("data:image/");
    }
    !lower.contains("javascript:") && !lower.starts_with("vbscript:")
}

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

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn tags_parse_both_cases() {
        let open = tag("<A HREF=\"x\">").unwrap();
        assert_eq!(open.name, "a");
        assert!(!open.closing);
        assert_eq!(attr(open.raw, "href"), Some("x"));
        assert!(tag("</b>").unwrap().closing);
        assert!(tag("<br/>").unwrap().self_closing);
        assert!(tag("plain").is_none());
    }

    #[test]
    fn comments_and_scripts_are_recognised() {
        assert!(is_comment("<!-- x -->"));
        assert!(is_dangerous("<script>alert(1)</script>"));
        assert!(!is_dangerous("<b>"));
    }

    #[test]
    fn entities_decode() {
        assert_eq!(decode("a &amp; b &lt;c&gt; &#65;"), "a & b <c> A");
    }

    #[test]
    fn html_table_becomes_ir() {
        let raw = "<table><thead><tr><th>分组</th><th>项目</th></tr></thead>\
<tbody><tr><td>研发</td><td>后端</td></tr></tbody></table>";
        let table = table(raw).unwrap();
        assert_eq!(table.head.len(), 2);
        assert_eq!(table.rows.len(), 1);
        assert_eq!(crate::ir::flatten(&table.rows[0][1]), "后端");
    }
}
