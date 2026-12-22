//! 块级与行内元素 → docx-rs 的段落 / 表格。

use docx_rs::{
    AlignmentType, DocumentChild, Hyperlink, HyperlinkType, Paragraph, Run, Table, TableBorders,
    TableRow, WidthType,
};

use crate::api::{CalloutLabels, ExportRequest, ExportWarning};
use crate::assets::Store;
use crate::ir::{Align, Block, CalloutKind, DiagramKind, Image, Inline, ListItem};
use crate::theme::Theme;

pub(super) use super::inline::{InlineChild, TextStyle};

use super::inline::{self, runs_of, tight_spacing};
use super::{callout, caption, container, half_points, line_spacing, media, table, tex};

pub(super) struct Emit<'a> {
    pub theme: Theme,
    /// callout 标题文案由前端给：Rust 不持有面向用户的字符串
    pub labels: CalloutLabels,
    pub store: Store,
    /// 版心宽度（twips）
    pub content: i32,
    /// 版心高度（twips），图片自适应时用来限制最大高度
    pub content_h: i32,
    /// 图片最大宽度占版心百分比（40–100）
    pub image_width: f32,
    pub children: Vec<DocumentChild>,
    /// (占位标记, OMML)：落盘后由 `patch` 换掉
    pub math: Vec<(String, String)>,
    pub warnings: &'a mut Vec<ExportWarning>,
    /// 脚注定义：label → 内容块。Word 的脚注是文档级的，
    /// 引用处要能拿到正文，所以先把定义收进来再渲染。
    pub footnotes: std::collections::HashMap<String, Vec<Block>>,
    /// 当前嵌套引用的层级：每层多缩进 240 twips
    quote_depth: usize,
    seq: usize,
}

impl<'a> Emit<'a> {
    pub fn new(
        req: &ExportRequest,
        theme: Theme,
        content: i32,
        content_h: i32,
        warnings: &'a mut Vec<ExportWarning>,
    ) -> Self {
        Self {
            theme,
            labels: req.options.labels.clone(),
            store: super::store_for(req),
            content,
            content_h,
            image_width: req.options.image_width,
            children: Vec::new(),
            math: Vec::new(),
            warnings,
            footnotes: std::collections::HashMap::new(),
            quote_depth: 0,
            seq: 0,
        }
    }

    /// 先把脚注定义收进表里：渲染到引用处时才知道那条脚注写了什么。
    pub fn collect_footnotes(&mut self, blocks: &[Block]) {
        for block in blocks {
            if let Block::FootnoteDef { label, blocks } = block {
                self.footnotes.insert(label.clone(), blocks.clone());
            }
        }
    }

    pub fn push(&mut self, child: DocumentChild) {
        self.children.push(child);
    }

    pub fn into_parts(self) -> (Vec<DocumentChild>, Vec<(String, String)>) {
        (self.children, self.math)
    }

    pub fn blocks(&mut self, blocks: &[Block]) {
        for block in blocks {
            self.block(block);
        }
    }

    /// 收集一段子块（callout 的单元格、列表项里都要装一整段内容）。
    pub fn blocks_into(&mut self, blocks: &[Block]) -> Vec<DocumentChild> {
        let saved = std::mem::take(&mut self.children);
        self.blocks(blocks);
        let out = std::mem::take(&mut self.children);
        self.children = saved;
        out
    }

    fn block(&mut self, block: &Block) {
        match block {
            Block::Heading { level, text } => {
                let style = TextStyle {
                    size_pt: Some(self.theme.heading_pt(*level)),
                    ..Default::default()
                };
                let paragraph =
                    self.paragraph(text, style, |p| p.style(&format!("Heading{level}")));
                self.push(DocumentChild::Paragraph(Box::new(paragraph)));
            }
            Block::Para(inlines) => {
                if inlines.is_empty() {
                    return;
                }
                let paragraph = self.paragraph(inlines, TextStyle::default(), |p| p);
                self.push(DocumentChild::Paragraph(Box::new(paragraph)));
            }
            Block::List {
                ordered,
                start,
                tight,
                items,
            } => {
                let _ = tight;
                self.list(*ordered, *start, items);
            }
            Block::Quote(inner) => self.quote(inner),
            Block::Callout { kind, blocks } => self.callout(*kind, blocks),
            Block::Container {
                kind,
                title,
                blocks,
            } => self.container(*kind, title.as_deref(), blocks),
            Block::Code { lang, text, spans } => self.code(lang.as_deref(), text, spans.as_deref()),
            Block::Table(ir) => {
                let built = table::build(self, ir);
                self.push(DocumentChild::Table(Box::new(built)));
            }
            Block::Rule => self.rule(),
            Block::Math { tex, display } => self.math(tex, *display),
            Block::Diagram {
                kind,
                source,
                svg,
                png,
            } => self.diagram(*kind, source, svg.as_deref(), png.as_deref()),
            Block::Image(image) => self.image(image),
            // 定义已经收进 `footnotes`，由引用处的 Word 脚注带出来
            Block::FootnoteDef { .. } => {}
            Block::Html(raw) => self.html(raw),
        }
    }

    /// 块级 HTML：Word 里没有 `details` 这种东西，降级成一段文字。
    /// 内容一个字都不丢——这是"HTML 阻断导出"最不该出现的失败。
    fn html(&mut self, raw: &str) {
        let text = crate::parse::html::to_text(raw);
        if text.is_empty() {
            return;
        }
        let paragraph = Paragraph::new()
            .line_spacing(line_spacing(&self.theme))
            .add_run(Run::new().add_text(text).color(self.theme.ink.hex()));
        self.push(DocumentChild::Paragraph(Box::new(paragraph)));
    }

    fn rule(&mut self) {
        let paragraph = Paragraph::new().align(AlignmentType::Center).add_run(
            Run::new()
                .add_text("─".repeat(24))
                .color(self.theme.stroke.hex()),
        );
        self.push(DocumentChild::Paragraph(Box::new(paragraph)));
    }

    fn quote(&mut self, inner: &[Block]) {
        // 引用块用"缩进 + 压暗"表达，不用表格：跨页更自然，也不会被 Word 当成数据。
        // 层级记在 quote_depth 上，嵌套引用才会一层比一层更缩进。
        self.quote_depth += 1;
        self.blocks(inner);
        self.quote_depth -= 1;
    }

    fn quote_indent(&self) -> i32 {
        self.quote_depth as i32 * 240
    }

    fn callout(&mut self, kind: CalloutKind, blocks: &[Block]) {
        let cell = callout::build(self, kind, blocks);
        self.framed_cell(cell);
    }

    fn container(&mut self, kind: crate::ir::ContainerKind, title: Option<&str>, blocks: &[Block]) {
        let cell = container::build(self, kind, title, blocks);
        self.framed_cell(cell);
    }

    /// 把单元格包成满版宽的 1×1 表格，后垫空段落防止相邻表格被 Word 合并。
    fn framed_cell(&mut self, cell: docx_rs::TableCell) {
        let margins = docx_rs::TableCellMargins::new()
            .margin_left(220, WidthType::Dxa)
            .margin_right(200, WidthType::Dxa)
            .margin_top(140, WidthType::Dxa)
            .margin_bottom(140, WidthType::Dxa);
        let table = Table::new(vec![TableRow::new(vec![cell])])
            .width(self.content as usize, WidthType::Dxa)
            .set_grid(vec![self.content as usize])
            .set_borders(TableBorders::with_empty())
            .margins(margins);
        self.push(DocumentChild::Table(Box::new(table)));
        self.push(DocumentChild::Paragraph(Box::new(
            Paragraph::new().line_spacing(line_spacing(&self.theme)),
        )));
    }

    fn list(&mut self, ordered: bool, start: u64, items: &[ListItem]) {
        for (index, item) in items.iter().enumerate() {
            let marker = if ordered {
                format!("{}. ", start + index as u64)
            } else {
                "• ".to_string()
            };
            let base = self.quote_indent();
            let inner = self.blocks_into(&item.blocks);
            let mut first = true;
            for child in inner {
                match child {
                    DocumentChild::Paragraph(paragraph) => {
                        let mut paragraph = paragraph
                            .indent(Some(base + 360), None, None, None)
                            .line_spacing(tight_spacing(&self.theme));
                        if first {
                            let mut line = Paragraph::new()
                                .indent(Some(base + 360), None, None, None)
                                .line_spacing(tight_spacing(&self.theme))
                                .add_run(
                                    Run::new()
                                        .add_text(&marker)
                                        .size(half_points(self.theme.body_pt)),
                                );
                            for run in runs_of(&paragraph) {
                                line = line.add_run(run);
                            }
                            self.push(DocumentChild::Paragraph(Box::new(line)));
                            first = false;
                        } else {
                            paragraph = paragraph
                                .indent(Some(base + 720), None, None, None)
                                .line_spacing(tight_spacing(&self.theme));
                            self.push(DocumentChild::Paragraph(Box::new(paragraph)));
                        }
                    }
                    other => self.push(other),
                }
            }
            if first {
                let line = Paragraph::new()
                    .indent(Some(base + 360), None, None, None)
                    .add_run(Run::new().add_text(&marker));
                self.push(DocumentChild::Paragraph(Box::new(line)));
            }
        }
    }

    /// 代码块：底色 + 语言标签 + 逐 token 着色。细节在 `code.rs`。
    fn code(
        &mut self,
        lang: Option<&str>,
        text: &str,
        spans: Option<&[Vec<crate::api::CodeSpan>]>,
    ) {
        let table = super::code::block(&self.theme, self.content, lang, text, spans);
        self.push(DocumentChild::Table(Box::new(table)));
        self.push(DocumentChild::Paragraph(Box::new(
            Paragraph::new().line_spacing(line_spacing(&self.theme)),
        )));
    }

    fn math(&mut self, tex: &str, display: bool) {
        let marker = self.placeholder(tex, display);
        let paragraph = Paragraph::new()
            .align(AlignmentType::Center)
            .line_spacing(line_spacing(&self.theme))
            .add_run(Run::new().add_text(&marker).color(self.theme.ink.hex()));
        self.push(DocumentChild::Paragraph(Box::new(paragraph)));
    }

    /// 记下一条公式，返回落在正文里的占位标记。落盘后由 `patch` 换成 OMML。
    pub(super) fn placeholder(&mut self, tex: &str, display: bool) -> String {
        let converted = tex::convert(tex, display);
        if !converted.approximated.is_empty() {
            self.warnings.push(ExportWarning {
                code: "math_approximated".into(),
                detail: format!(
                    "公式里有未识别的命令：{}",
                    converted.approximated.join(", ")
                ),
            });
        }
        self.seq += 1;
        let marker = format!("TALCMATH{:06}", self.seq);
        self.math.push((marker.clone(), converted.omml));
        marker
    }

    fn diagram(&mut self, kind: DiagramKind, source: &str, _svg: Option<&str>, png: Option<&[u8]>) {
        let Some(png) = png else {
            self.warnings.push(ExportWarning {
                code: "diagram_missing".into(),
                detail: format!("{} 缺少预渲染 PNG，已降级为代码块", kind.id()),
            });
            self.code(Some(kind.id()), source, None);
            return;
        };
        match media::from_png(png) {
            Ok(image) => {
                let paragraph = self.image_paragraph(&image);
                self.push(DocumentChild::Paragraph(Box::new(paragraph)));
            }
            Err(error) => {
                self.warnings.push(ExportWarning {
                    code: "diagram_failed".into(),
                    detail: error,
                });
                self.code(Some(kind.id()), source, None);
            }
        }
    }

    fn image(&mut self, image: &Image) {
        match media::load(&self.store, &image.src) {
            Ok(loaded) => {
                let paragraph = self.image_paragraph(&loaded);
                self.push(DocumentChild::Paragraph(Box::new(paragraph)));
                if !image.alt.is_empty() {
                    self.push(DocumentChild::Paragraph(Box::new(caption(
                        &image.alt,
                        &self.theme,
                    ))));
                }
            }
            Err(()) => {
                self.warnings.push(ExportWarning {
                    code: "image_missing".into(),
                    detail: image.src.clone(),
                });
                let paragraph = Paragraph::new()
                    .align(AlignmentType::Center)
                    .add_run(Run::new().add_text(format!("[图片：{}]", image.alt)));
                self.push(DocumentChild::Paragraph(Box::new(paragraph)));
            }
        }
    }

    /// 图片的显示尺寸（EMU）：宽度按选项（默认 80%）限制、高度最多占版心 60%。
    /// 满宽图会把正文切成两半，长截图则会把整页顶走；留一点余量给图注与前后文。
    pub(super) fn fit_image(&self, px: (u32, u32)) -> (u32, u32) {
        let ratio = f64::from(self.image_width.clamp(40.0, 100.0) / 100.0);
        let max_w = (self.content.max(1) as f64 * 635.0 * ratio).round() as u64;
        let max_h = self.content_h.max(1) as u64 * 635 * 3 / 5;
        media::fit(px, max_w, max_h)
    }

    fn image_paragraph(&self, image: &media::ImageBox) -> Paragraph {
        let (w, h) = self.fit_image(image.px);
        media::image_paragraph(image, w, h)
    }

    /// 行内序列 → 段落。`decorate` 用来加样式、缩进这类段落级设置。
    pub fn paragraph<F>(&mut self, inlines: &[Inline], style: TextStyle, decorate: F) -> Paragraph
    where
        F: FnOnce(Paragraph) -> Paragraph,
    {
        let mut paragraph = Paragraph::new().line_spacing(line_spacing(&self.theme));
        let indent = self.quote_indent();
        if indent > 0 {
            paragraph = paragraph.indent(Some(indent), None, None, None);
        }
        for child in inline::children(self, inlines, &style) {
            paragraph = match child {
                InlineChild::Run(run) => paragraph.add_run(run),
                InlineChild::Link { href, run } => paragraph
                    .add_hyperlink(Hyperlink::new(href, HyperlinkType::External).add_run(run)),
            };
        }
        decorate(paragraph)
    }

    /// 表格单元格用：行内序列 + 对齐。
    pub fn cell_paragraph(&mut self, inlines: &[Inline], align: Align, header: bool) -> Paragraph {
        let style = TextStyle {
            bold: header,
            ..Default::default()
        };
        let target = match align {
            Align::Center => AlignmentType::Center,
            Align::Right => AlignmentType::Right,
            _ => AlignmentType::Left,
        };
        self.paragraph(inlines, style, |p| p.align(target))
    }
}
