//! 块级与行内元素 → docx-rs 的段落 / 表格。

use docx_rs::{
    AlignmentType, BreakType, DocumentChild, Hyperlink, HyperlinkType, Paragraph, Run, Shading,
    Table, TableBorders, TableCell, TableRow, WidthType,
};

use crate::api::{CalloutLabels, ExportRequest, ExportWarning};
use crate::assets::Store;
use crate::ir::{Align, Block, CalloutKind, DiagramKind, Image, Inline, ListItem};
use crate::theme::Theme;

pub(super) use super::inline::{InlineChild, TextStyle};

use super::inline::{self, code_fonts as media_code_fonts, runs_of, tight_spacing};
use super::{callout, caption, half_points, line_spacing, media, table, tex};
use crate::emit::highlight;

pub(super) struct Emit<'a> {
    pub theme: Theme,
    /// callout 标题文案由前端给：Rust 不持有面向用户的字符串
    pub labels: CalloutLabels,
    pub store: Store,
    /// 版心宽度（twips）
    pub content: i32,
    pub children: Vec<DocumentChild>,
    /// (占位标记, OMML)：落盘后由 `patch` 换掉
    pub math: Vec<(String, String)>,
    pub warnings: &'a mut Vec<ExportWarning>,
    seq: usize,
}

impl<'a> Emit<'a> {
    pub fn new(
        req: &ExportRequest,
        theme: Theme,
        content: i32,
        warnings: &'a mut Vec<ExportWarning>,
    ) -> Self {
        Self {
            theme,
            labels: req.options.labels.clone(),
            store: super::store_for(req),
            content,
            children: Vec::new(),
            math: Vec::new(),
            warnings,
            seq: 0,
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
            Block::Code { lang, text } => self.code(lang.as_deref(), text),
            Block::Table(ir) => {
                let built = table::build(self, ir);
                self.push(DocumentChild::Table(Box::new(built)));
            }
            Block::Rule => self.rule(),
            Block::Math { tex, display } => self.math(tex, *display),
            Block::Diagram { kind, source, svg } => self.diagram(*kind, source, svg.as_deref()),
            Block::Image(image) => self.image(image),
            Block::FootnoteDef { label, blocks } => self.footnote(label, blocks),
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
        // 引用块用"缩进 + 压暗"表达，不用表格：跨页更自然，也不会被 Word 当成数据
        for child in self.blocks_into(inner) {
            match child {
                DocumentChild::Paragraph(paragraph) => {
                    let paragraph = paragraph
                        .indent(Some(240), None, None, None)
                        .line_spacing(line_spacing(&self.theme));
                    self.push(DocumentChild::Paragraph(Box::new(paragraph)));
                }
                other => self.push(other),
            }
        }
    }

    fn callout(&mut self, kind: CalloutKind, blocks: &[Block]) {
        let cell = callout::build(self, kind, blocks);
        let table = Table::new(vec![TableRow::new(vec![cell])])
            .width(self.content as usize, WidthType::Dxa)
            .set_grid(vec![self.content as usize])
            // 框线只由单元格的左边框提供，表格本身不能带默认四边
            .set_borders(TableBorders::with_empty())
            // 左边留得比默认宽：色条是 3pt 的实线，正文贴着它会显得挤
            .margins(
                docx_rs::TableCellMargins::new()
                    .margin_left(220, WidthType::Dxa)
                    .margin_right(200, WidthType::Dxa)
                    .margin_top(140, WidthType::Dxa)
                    .margin_bottom(140, WidthType::Dxa),
            );
        self.push(DocumentChild::Table(Box::new(table)));
        // 两块表格紧贴时 Word 会把它们并成一张，中间垫一个空段落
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
            let inner = self.blocks_into(&item.blocks);
            let mut first = true;
            for child in inner {
                match child {
                    DocumentChild::Paragraph(paragraph) => {
                        let mut paragraph = paragraph
                            .indent(Some(360), None, None, None)
                            .line_spacing(tight_spacing(&self.theme));
                        if first {
                            let mut line = Paragraph::new()
                                .indent(Some(360), None, None, None)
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
                                .indent(Some(720), None, None, None)
                                .line_spacing(tight_spacing(&self.theme));
                            self.push(DocumentChild::Paragraph(Box::new(paragraph)));
                        }
                    }
                    other => self.push(other),
                }
            }
            if first {
                let line = Paragraph::new()
                    .indent(Some(360), None, None, None)
                    .add_run(Run::new().add_text(&marker));
                self.push(DocumentChild::Paragraph(Box::new(line)));
            }
        }
    }

    /// 代码块：底色 + 语言标签 + 逐 token 着色。
    ///
    /// 以前只输出等宽黑字，导出的 PDF/DOCX 里所有语言长得一样，
    /// 读者分不清 `rust` 与 `bash`。高亮在 `emit::highlight` 里算一次，
    /// 三个后端共用同一份颜色。
    fn code(&mut self, lang: Option<&str>, text: &str) {
        let mut cell = TableCell::new().shading(Shading::new().fill(self.theme.inset.hex()));
        if let Some(lang) = lang {
            cell = cell.add_paragraph(
                Paragraph::new().add_run(
                    Run::new()
                        .add_text(lang)
                        .fonts(media_code_fonts())
                        .size(half_points(self.theme.code_pt * 0.82))
                        .color(self.theme.muted.hex()),
                ),
            );
        }

        let mut paragraph = Paragraph::new().line_spacing(
            docx_rs::LineSpacing::new()
                .line(240)
                .line_rule(docx_rs::LineSpacingType::Auto)
                .before(0)
                .after(0),
        );
        for (index, spans) in highlight::lines(lang, text).iter().enumerate() {
            if index > 0 {
                paragraph = paragraph.add_run(Run::new().add_break(BreakType::TextWrapping));
            }
            if spans.is_empty() {
                paragraph = paragraph.add_run(Run::new().add_text(" "));
                continue;
            }
            for span in spans {
                let color = span.color.clone().unwrap_or_else(|| self.theme.ink.hex());
                paragraph = paragraph.add_run(
                    Run::new()
                        .add_text(&span.text)
                        .fonts(media_code_fonts())
                        .size(half_points(self.theme.code_pt))
                        .color(color),
                );
            }
        }

        let table = Table::new(vec![TableRow::new(vec![cell.add_paragraph(paragraph)])])
            .width(self.content as usize, WidthType::Dxa)
            .set_grid(vec![self.content as usize])
            .set_borders(TableBorders::with_empty());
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

    fn diagram(&mut self, kind: DiagramKind, source: &str, svg: Option<&str>) {
        let Some(svg) = svg else {
            self.warnings.push(ExportWarning {
                code: "diagram_missing".into(),
                detail: format!("{} 缺少预渲染 SVG，已降级为代码块", kind.id()),
            });
            self.code(Some(kind.id()), source);
            return;
        };
        match media::from_svg(svg) {
            Ok(image) => {
                let paragraph = self.image_paragraph(&image);
                self.push(DocumentChild::Paragraph(Box::new(paragraph)));
            }
            Err(error) => {
                self.warnings.push(ExportWarning {
                    code: "diagram_failed".into(),
                    detail: error,
                });
                self.code(Some(kind.id()), source);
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

    fn image_paragraph(&self, image: &media::ImageBox) -> Paragraph {
        // 版心宽度换算成 EMU：1 twip = 635 EMU
        let max_emu = self.content as u64 * 635;
        let natural = image.emu();
        let (w, h) = if u64::from(natural.0) > max_emu {
            let scale = max_emu as f64 / f64::from(natural.0);
            (max_emu as u32, (f64::from(natural.1) * scale) as u32)
        } else {
            natural
        };
        let pic =
            docx_rs::Pic::new_with_dimensions(image.png.clone(), image.px.0, image.px.1).size(w, h);
        Paragraph::new()
            .align(AlignmentType::Center)
            .add_run(Run::new().add_image(pic))
    }

    fn footnote(&mut self, label: &str, blocks: &[Block]) {
        let mut paragraph = Paragraph::new()
            .line_spacing(line_spacing(&self.theme))
            .add_run(
                Run::new()
                    .add_text(format!("[{label}] "))
                    .size(half_points(self.theme.body_pt * 0.9))
                    .color(self.theme.muted.hex()),
            );
        for child in self.blocks_into(blocks) {
            if let DocumentChild::Paragraph(inner) = child {
                for run in runs_of(&inner) {
                    paragraph = paragraph.add_run(run);
                }
            }
        }
        self.push(DocumentChild::Paragraph(Box::new(paragraph)));
    }

    /// 行内序列 → 段落。`decorate` 用来加样式、缩进这类段落级设置。
    pub fn paragraph<F>(&mut self, inlines: &[Inline], style: TextStyle, decorate: F) -> Paragraph
    where
        F: FnOnce(Paragraph) -> Paragraph,
    {
        let mut paragraph = Paragraph::new().line_spacing(line_spacing(&self.theme));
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
