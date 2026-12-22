//! 导出用的文档中间表示。
//!
//! 三个后端（docx / pdf / html）共用这一份结构：解析只做一次，样式只定义一次，
//! 产物才不会出现"Word 里一个样、PDF 里另一个样"。IR 不过 IPC——跨进程传的是
//! 原始 Markdown 文本，解析留在 Rust 内部。

/// 一份待导出的文档。
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Document {
    /// front-matter 里的标题；没有就是 None。
    pub title: Option<String>,
    /// front-matter 里的标量字段，按原始顺序。
    pub meta: Vec<(String, String)>,
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Block {
    Heading {
        level: u8,
        text: Vec<Inline>,
    },
    Para(Vec<Inline>),
    List {
        ordered: bool,
        start: u64,
        tight: bool,
        items: Vec<ListItem>,
    },
    Quote(Vec<Block>),
    Callout {
        kind: CalloutKind,
        blocks: Vec<Block>,
    },
    /// VitePress / VuePress 风格的 `::: kind [标题]` 容器。
    Container {
        kind: ContainerKind,
        title: Option<String>,
        blocks: Vec<Block>,
    },
    Code {
        lang: Option<String>,
        text: String,
        /// 前端预高亮片段；缺失时后端按纯文本输出。
        spans: Option<Vec<Vec<crate::api::CodeSpan>>>,
    },
    Table(Table),
    Rule,
    Math {
        tex: String,
        display: bool,
    },
    /// mermaid / 白板：源码 + 前端预渲染出来的 SVG（可能缺失）。
    Diagram {
        kind: DiagramKind,
        source: String,
        svg: Option<String>,
        /// DOCX 用的 PNG 字节（前端 Canvas 栅格化）。
        png: Option<Vec<u8>>,
    },
    Image(Image),
    FootnoteDef {
        label: String,
        blocks: Vec<Block>,
    },
    /// 原样保留的块级 HTML（`<details>`、`<div>` 之类）。
    /// HTML 后端原样输出；Word/PDF 降级成文字，内容不丢。
    Html(String),
}

#[derive(Debug, Clone, PartialEq)]
pub struct ListItem {
    pub blocks: Vec<Block>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Table {
    pub align: Vec<Align>,
    pub head: Vec<Vec<Inline>>,
    pub rows: Vec<Vec<Vec<Inline>>>,
    /// 合并信息，与 `head` / `rows` 同形：
    /// `None` = 被上方或左侧的单元格覆盖（渲染时跳过这一格），
    /// `Some(1,1)` = 普通格。空向量表示"整张表没有合并"。
    pub spans: Vec<Vec<Option<CellSpan>>>,
}

/// 一个单元格跨几行几列。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CellSpan {
    pub rowspan: usize,
    pub colspan: usize,
}

impl Table {
    /// 列数取表头与各行的最大值，短行补空——少写一格不该让整张表错位。
    pub fn columns(&self) -> usize {
        let body = self.rows.iter().map(Vec::len).max().unwrap_or(0);
        self.head.len().max(body).max(1)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Align {
    None,
    Left,
    Center,
    Right,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Inline {
    Text(String),
    Code(String),
    Strong(Vec<Inline>),
    Emph(Vec<Inline>),
    Strike(Vec<Inline>),
    /// `<u>`：Word 与 PDF 都有原生下划线，HTML 直接用标签。
    Underline(Vec<Inline>),
    /// `<mark>`
    Mark(Vec<Inline>),
    /// `<sub>` / `<sup>`
    Sub(Vec<Inline>),
    Sup(Vec<Inline>),
    Link {
        href: String,
        children: Vec<Inline>,
    },
    Image(Image),
    Math(String),
    FootnoteRef(String),
    SoftBreak,
    HardBreak,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Image {
    pub src: String,
    pub alt: String,
    pub title: Option<String>,
}

/// 与 `src/editor/callout.ts` 的五类一一对应。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CalloutKind {
    Note,
    Tip,
    Important,
    Warning,
    Caution,
}

impl CalloutKind {
    /// 存进 IR 的稳定标识，同时是 i18n 键的后半段（`callout.tip`）。
    pub fn id(self) -> &'static str {
        match self {
            CalloutKind::Note => "note",
            CalloutKind::Tip => "tip",
            CalloutKind::Important => "important",
            CalloutKind::Warning => "warning",
            CalloutKind::Caution => "caution",
        }
    }
}

/// 与 `src/doc/containers.ts` 的五种容器一一对应。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ContainerKind {
    Tip,
    Info,
    Warning,
    Danger,
    Details,
}

impl ContainerKind {
    /// 存进 IR 的稳定标识，同时是 CSS 类与 i18n 键的后半段。
    pub fn id(self) -> &'static str {
        match self {
            ContainerKind::Tip => "tip",
            ContainerKind::Info => "info",
            ContainerKind::Warning => "warning",
            ContainerKind::Danger => "danger",
            ContainerKind::Details => "details",
        }
    }

    /// 复用提示块配色与标签的类型；`details` 为中性灰，没有对应的提示块类型。
    pub fn tone(self) -> Option<CalloutKind> {
        match self {
            ContainerKind::Tip => Some(CalloutKind::Tip),
            ContainerKind::Info => Some(CalloutKind::Note),
            ContainerKind::Warning => Some(CalloutKind::Warning),
            ContainerKind::Danger => Some(CalloutKind::Caution),
            ContainerKind::Details => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiagramKind {
    Mermaid,
    Canvas,
}

impl DiagramKind {
    pub fn id(self) -> &'static str {
        match self {
            DiagramKind::Mermaid => "mermaid",
            DiagramKind::Canvas => "canvas",
        }
    }
}

/// 把一段行内序列压成纯文本：图片替代文字、公式原文、脚注编号都要一个字符串。
pub fn flatten(inlines: &[Inline]) -> String {
    let mut out = String::new();
    for inline in inlines {
        match inline {
            Inline::Text(text) | Inline::Code(text) => out.push_str(text),
            Inline::Strong(inner)
            | Inline::Emph(inner)
            | Inline::Strike(inner)
            | Inline::Underline(inner)
            | Inline::Mark(inner)
            | Inline::Sub(inner)
            | Inline::Sup(inner) => {
                out.push_str(&flatten(inner));
            }
            Inline::Link { children, .. } => out.push_str(&flatten(children)),
            Inline::Image(image) => out.push_str(&image.alt),
            Inline::Math(tex) => out.push_str(tex),
            Inline::FootnoteRef(label) => out.push_str(label),
            Inline::SoftBreak => out.push(' '),
            Inline::HardBreak => out.push('\n'),
        }
    }
    out
}

/// 标题锚点：HTML 目录与 PDF 书签共用。只保留字母、数字与连字符。
pub fn slug(text: &str) -> String {
    let mut out = String::new();
    for ch in text.chars() {
        if ch.is_alphanumeric() {
            out.extend(ch.to_lowercase());
        } else if (ch.is_whitespace() || ch == '-' || ch == '_') && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').to_string()
}
