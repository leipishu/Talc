//! Markdown → IR。
//!
//! 事件流来自 `pulldown-cmark`（开 GFM 后 `> [!TIP]` 直接给 `BlockQuoteKind`），
//! 这里只做两件额外的事：把围栏识别成扩展块、把 `[[note]]` 拆成链接或图片。

mod containers;
mod emoji;
mod ext;
mod github;
pub(crate) mod html;
#[cfg(test)]
#[path = "html_tests.rs"]
mod html_tests;
mod inline;
mod normalize;
#[cfg(test)]
mod tests;
mod wikilink;

use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag};

use crate::api::{ExportWarning, RenderedAsset};
use crate::ir::{Align, Block, CalloutKind, Document, Inline, ListItem, Table};
use inline::inlines;
use normalize::{normalize_math, push_html};

pub struct Parsed {
    pub doc: Document,
    pub warnings: Vec<ExportWarning>,
}

/// 解析一篇 Markdown。`assets` 用来把前端预渲染的 SVG 挂到图表节点上。
pub fn parse(text: &str, assets: &[RenderedAsset]) -> Parsed {
    let front = talc_md::split(text);
    let meta = talc_md::fields(&front.inner);
    let title = meta
        .iter()
        .find(|(key, _)| key.eq_ignore_ascii_case("title"))
        .map(|(_, value)| clean_scalar(value))
        .filter(|value| !value.is_empty());

    let body = if front.present { &front.body } else { text };
    let blocks = parse_body(body, assets);

    Parsed {
        doc: Document {
            title,
            meta,
            blocks,
        },
        // 解析阶段不再产生告警：图表缺失、图片缺失等由各后端在渲染时按格式报。
        warnings: Vec::new(),
    }
}

/// 解析正文（不含 front-matter），递归处理 `:::` 容器。
fn parse_body(body: &str, assets: &[RenderedAsset]) -> Vec<Block> {
    // `$$` 块交给围栏解析：pulldown 的块级公式遇到 `\end{bmatrix}` 这类行会
    // 退化成标题（`{bmatrix}` 被当成标题属性），整段公式连同后面的正文一起变形。
    // 先统一换成 ```math 围栏，解析结果与块级公式完全一致。
    containers::parse_with_containers(&normalize_math(body), assets)
}

/// 把一段不含 `:::` 容器的 Markdown 交给 pulldown-cmark 解析。
pub(super) fn parse_pulldown(body: &str, assets: &[RenderedAsset]) -> Vec<Block> {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_MATH);
    options.insert(Options::ENABLE_GFM);
    options.insert(Options::ENABLE_HEADING_ATTRIBUTES);

    let events: Vec<Event> = Parser::new_ext(&body, options).collect();
    let mut cur = Cursor {
        events: &events,
        at: 0,
    };
    blocks(&mut cur, assets, 0)
}

/// front-matter 的标量可能带引号，去掉再当标题用。
fn clean_scalar(raw: &str) -> String {
    raw.trim().trim_matches(['"', '\'']).to_string()
}

pub(super) struct Cursor<'a, 'e> {
    pub(super) events: &'e [Event<'a>],
    pub(super) at: usize,
}

impl<'a> Cursor<'a, '_> {
    pub(super) fn peek(&self) -> Option<&Event<'a>> {
        self.events.get(self.at)
    }

    pub(super) fn bump(&mut self) -> Option<&Event<'a>> {
        let event = self.events.get(self.at);
        if event.is_some() {
            self.at += 1;
        }
        event
    }
}

/// 块级循环。遇到任何一个 `End` 就返回，由调用方消费那个结束事件——
/// 这样嵌套（列表里的引用、引用里的列表）不用各自记终止标签。
fn blocks(cur: &mut Cursor, assets: &[RenderedAsset], depth: usize) -> Vec<Block> {
    let mut out = Vec::new();
    // 防御畸形输入：嵌套超过 32 层直接停手，避免栈被打穿
    if depth > 32 {
        return out;
    }

    while let Some(event) = cur.peek() {
        match event {
            Event::End(_) => break,
            Event::Start(tag) => {
                let tag = tag.clone();
                match tag {
                    Tag::Paragraph => {
                        // `$$...$$` 单独成段时 pulldown 仍把它包在 Paragraph 里。
                        // 这里提成块级公式，否则它会变成一个"只有公式的段落"，
                        // DOCX/PDF 里就少了居中与间距。
                        if let (Some(Event::DisplayMath(tex)), Some(Event::End(_))) =
                            (cur.events.get(cur.at + 1), cur.events.get(cur.at + 2))
                        {
                            let tex = tex.to_string();
                            cur.at += 3;
                            out.push(Block::Math { tex, display: true });
                            continue;
                        }
                        cur.bump();
                        let inner = inlines(cur);
                        cur.bump();
                        if !inner.is_empty() {
                            out.push(Block::Para(inner));
                        }
                    }
                    Tag::Heading { level, .. } => {
                        cur.bump();
                        let inner = inlines(cur);
                        cur.bump();
                        out.push(Block::Heading {
                            level: heading_level(level),
                            text: inner,
                        });
                    }
                    Tag::BlockQuote(kind) => {
                        cur.bump();
                        let inner = blocks(cur, assets, depth + 1);
                        cur.bump();
                        match kind {
                            Some(kind) => out.push(Block::Callout {
                                kind: callout_kind(kind),
                                blocks: inner,
                            }),
                            None => out.push(Block::Quote(inner)),
                        }
                    }
                    Tag::List(start) => {
                        cur.bump();
                        out.push(list(cur, assets, start, depth));
                    }
                    Tag::CodeBlock(kind) => {
                        cur.bump();
                        out.push(code_block(cur, &kind, assets));
                    }
                    Tag::Table(aligns) => {
                        cur.bump();
                        out.push(Block::Table(table(cur, &aligns)));
                    }
                    Tag::FootnoteDefinition(label) => {
                        cur.bump();
                        let inner = blocks(cur, assets, depth + 1);
                        cur.bump();
                        out.push(Block::FootnoteDef {
                            label: label.to_string(),
                            blocks: inner,
                        });
                    }
                    // 块级位置出现的行内容器：收进一个段落
                    Tag::Emphasis
                    | Tag::Strong
                    | Tag::Strikethrough
                    | Tag::Link { .. }
                    | Tag::Image { .. } => {
                        // `inlines` 自己会消费掉这个 Start 与配对的 End。
                        // 以前这里多补了一次 `bump`，于是把条目/段落的 End 也吃掉了——
                        // 列表项以 `**粗体**` 开头时，整个列表后面的正文全部消失。
                        let inner = inlines(cur);
                        if !inner.is_empty() {
                            out.push(Block::Para(inner));
                        }
                    }
                    Tag::HtmlBlock => {
                        cur.bump();
                        let mut raw = String::new();
                        while let Some(event) = cur.peek() {
                            match event {
                                Event::Html(chunk) | Event::InlineHtml(chunk) => {
                                    raw.push_str(chunk);
                                    cur.bump();
                                }
                                Event::End(_) => break,
                                _ => {
                                    cur.bump();
                                }
                            }
                        }
                        // 消费 `End(HtmlBlock)`。以前这里漏了一步，结束事件留在流里，
                        // 外层 `blocks` 把它当成自己的结束——第一个 HTML 注释之后
                        // 的整篇正文就这样消失了。
                        if matches!(cur.peek(), Some(Event::End(_))) {
                            cur.bump();
                        }
                        push_html(&raw, &mut out);
                    }
                    _ => {
                        cur.bump();
                    }
                }
            }
            Event::Rule => {
                cur.bump();
                out.push(Block::Rule);
            }
            Event::DisplayMath(tex) => {
                let tex = tex.to_string();
                cur.bump();
                out.push(Block::Math { tex, display: true });
            }
            Event::InlineMath(_)
            | Event::Text(_)
            | Event::Code(_)
            | Event::Html(_)
            | Event::InlineHtml(_)
            | Event::SoftBreak
            | Event::HardBreak
            | Event::TaskListMarker(_)
            | Event::FootnoteReference(_) => {
                let inner = inlines(cur);
                if !inner.is_empty() {
                    out.push(Block::Para(inner));
                }
            }
        }
    }
    out
}

fn heading_level(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}

fn callout_kind(kind: pulldown_cmark::BlockQuoteKind) -> CalloutKind {
    use pulldown_cmark::BlockQuoteKind;
    match kind {
        BlockQuoteKind::Note => CalloutKind::Note,
        BlockQuoteKind::Tip => CalloutKind::Tip,
        BlockQuoteKind::Important => CalloutKind::Important,
        BlockQuoteKind::Warning => CalloutKind::Warning,
        BlockQuoteKind::Caution => CalloutKind::Caution,
    }
}

fn list(cur: &mut Cursor, assets: &[RenderedAsset], start: Option<u64>, depth: usize) -> Block {
    let mut items = Vec::new();
    let mut tight = true;
    while let Some(Event::Start(Tag::Item)) = cur.peek() {
        cur.bump();
        let inner = blocks(cur, assets, depth + 1);
        cur.bump();
        // 条目里没有段落包装（紧凑列表）时，缩进级别靠这个判断
        if inner.iter().any(|block| matches!(block, Block::Para(_))) {
            tight = false;
        }
        items.push(ListItem { blocks: inner });
    }
    cur.bump();
    Block::List {
        ordered: start.is_some(),
        start: start.unwrap_or(1),
        tight,
        items,
    }
}

fn code_block(cur: &mut Cursor, kind: &CodeBlockKind, assets: &[RenderedAsset]) -> Block {
    let lang = match kind {
        CodeBlockKind::Fenced(info) => info
            .split_whitespace()
            .next()
            .map(|word| word.to_ascii_lowercase()),
        CodeBlockKind::Indented => None,
    };
    let mut text = String::new();
    while let Some(event) = cur.peek() {
        match event {
            Event::Text(chunk) => {
                text.push_str(chunk);
                cur.bump();
            }
            Event::End(_) => break,
            _ => {
                cur.bump();
            }
        }
    }
    cur.bump();

    match ext::classify(lang.as_deref()) {
        Some(ext::Ext::Math) => Block::Math {
            tex: text.trim().to_string(),
            display: true,
        },
        Some(ext::Ext::Diagram(kind)) => {
            let entry = ext::asset(assets, kind.id(), &text);
            let svg = entry.and_then(|item| item.svg.clone());
            let png = entry
                .and_then(|item| item.png.as_deref())
                .and_then(decode_base64);
            Block::Diagram {
                kind,
                source: text.trim_end().to_string(),
                svg,
                png,
            }
        }
        None => {
            let key = format!("code:{}", lang.as_deref().unwrap_or(""));
            let spans = ext::asset(assets, &key, &text).and_then(|item| item.spans.clone());
            Block::Code { lang, text, spans }
        }
    }
}

/// 前端传回的 base64（不含 data: 前缀）。解码失败就当没有，让后端按缺失降级。
fn decode_base64(value: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(value.trim())
        .ok()
}

fn table(cur: &mut Cursor, aligns: &[pulldown_cmark::Alignment]) -> Table {
    let align = aligns
        .iter()
        .map(|value| match value {
            pulldown_cmark::Alignment::None => Align::None,
            pulldown_cmark::Alignment::Left => Align::Left,
            pulldown_cmark::Alignment::Center => Align::Center,
            pulldown_cmark::Alignment::Right => Align::Right,
        })
        .collect();

    let mut head = Vec::new();
    if matches!(cur.peek(), Some(Event::Start(Tag::TableHead))) {
        cur.bump();
        head = cells(cur);
        cur.bump();
    }

    let mut rows = Vec::new();
    while let Some(Event::Start(Tag::TableRow)) = cur.peek() {
        cur.bump();
        rows.push(cells(cur));
        cur.bump();
    }
    cur.bump();

    Table {
        align,
        head,
        rows,
        // markdown 的 `| a | b |` 没有合并语法
        spans: Vec::new(),
    }
}

/// 一行里的单元格。调用前光标停在 `TableRow` 之后。
fn cells(cur: &mut Cursor) -> Vec<Vec<Inline>> {
    let mut out = Vec::new();
    while let Some(Event::Start(Tag::TableCell)) = cur.peek() {
        cur.bump();
        out.push(inlines(cur));
        cur.bump();
    }
    out
}
