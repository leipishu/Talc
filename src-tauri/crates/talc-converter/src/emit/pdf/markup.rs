//! IR → Typst 源码。
//!
//! 生成的标记全部走函数调用（`#heading[...]`、`#table(...)`），不拼 `= 标题`
//! 这类简写：正文里出现 `*`、`_`、`#` 时简写要转义一大串字符，函数形式只
//! 需要处理字符串里的引号与反斜杠。

use crate::api::{CalloutLabels, ExportRequest, ExportWarning};
use crate::assets::{self, Store};
use crate::ir::{Align, Block, CalloutKind, DiagramKind, Document, Image, Inline, ListItem, Table};
use crate::theme::Theme;

use super::math;
use super::paper::{paper_mm, preamble};
use super::text::{column_fractions, image_px, is_external, lit, quoted};

pub struct Rendered {
    pub source: String,
    /// 虚拟路径 → 字节。Typst 的 `image()` 通过 World::file 取。
    pub files: Vec<(String, Vec<u8>)>,
}

pub fn document(
    doc: &Document,
    req: &ExportRequest,
    theme: &Theme,
    warnings: &mut Vec<ExportWarning>,
    math_fonts: &[&str],
) -> Rendered {
    let content_pt = (paper_mm(req.options.paper) - req.options.margin_mm * 2.0) * 72.0 / 25.4;
    let mut ctx = Ctx {
        theme,
        labels: &req.options.labels,
        store: Store::new(
            std::path::Path::new(&req.path),
            req.root.as_deref().map(std::path::Path::new),
        ),
        files: Vec::new(),
        warnings,
        content_pt,
        footnotes: Vec::new(),
    };

    ctx.collect_footnotes(&doc.blocks);
    let body = ctx.blocks(&doc.blocks);

    let mut source = preamble(req, theme, math_fonts);
    if let Some(title) = &doc.title {
        source.push_str(&format!(
            "#block(below: 1.2em)[#text(size: {:.1}pt, weight: \"bold\")[#lit({})]]\n",
            theme.heading_pt(1),
            quoted(title)
        ));
    }
    if req.options.toc {
        source.push_str("#outline(title: [目录], depth: 3)\n#v(1em)\n");
    }
    source.push_str(&body);

    Rendered {
        source,
        files: ctx.files,
    }
}

struct Ctx<'a> {
    theme: &'a Theme,
    labels: &'a CalloutLabels,
    store: Store,
    files: Vec<(String, Vec<u8>)>,
    warnings: &'a mut Vec<ExportWarning>,
    content_pt: f32,
    /// 脚注先排好：正文里的引用可能出现在定义之前。
    footnotes: Vec<(String, String)>,
}

impl Ctx<'_> {
    fn collect_footnotes(&mut self, blocks: &[Block]) {
        for block in blocks {
            match block {
                Block::FootnoteDef { label, blocks } => {
                    let body = self.blocks(blocks);
                    self.footnotes.push((label.clone(), body));
                }
                Block::Quote(inner) | Block::Callout { blocks: inner, .. } => {
                    self.collect_footnotes(inner)
                }
                Block::List { items, .. } => {
                    for item in items {
                        self.collect_footnotes(&item.blocks);
                    }
                }
                _ => {}
            }
        }
    }

    fn blocks(&mut self, blocks: &[Block]) -> String {
        let mut out = String::new();
        for block in blocks {
            out.push_str(&self.block(block));
        }
        out
    }

    fn block(&mut self, block: &Block) -> String {
        match block {
            Block::Heading { level, text } => format!(
                "#heading(level: {level})[{}]\n",
                self.inlines(text)
            ),
            Block::Para(inlines) => {
                if inlines.is_empty() {
                    String::new()
                } else {
                    format!("{}\n\n", self.inlines(inlines))
                }
            }
            Block::List {
                ordered,
                start,
                items,
                ..
            } => self.list(*ordered, *start, items),
            Block::Quote(inner) => format!(
                "#block(stroke: (left: 3pt + rgb(\"{}\")), inset: (left: 12pt), above: 1em, below: 1em)[{}]\n",
                self.theme.accent.css(),
                self.blocks(inner)
            ),
            Block::Callout { kind, blocks } => self.callout(*kind, blocks),
            Block::Code { lang, text } => self.code(lang.as_deref(), text),
            Block::Table(table) => self.table(table),
            Block::Rule => format!(
                "#line(length: 100%, stroke: 0.6pt + rgb(\"{}\"))\n#v(0.6em)\n",
                self.theme.stroke.css()
            ),
            Block::Math { tex, display } => {
                let converted = math::convert(tex);
                if !converted.approximated.is_empty() {
                    self.warnings.push(ExportWarning {
                        code: "math_approximated".into(),
                        detail: format!(
                            "公式里有未识别的命令：{}",
                            converted.approximated.join(", ")
                        ),
                    });
                }
                if *display {
                    format!("$ {} $\n", converted.body)
                } else {
                    format!("${}$", converted.body)
                }
            }
            Block::Diagram { kind, source, svg } => self.diagram(*kind, source, svg.as_deref()),
            Block::Image(image) => self.image(image),
            Block::FootnoteDef { .. } => String::new(),
            // Typst 里没有 HTML：按纯文字排，内容不丢
            Block::Html(raw) => {
                let text = crate::parse::html::to_text(raw);
                if text.is_empty() {
                    String::new()
                } else {
                    format!("#par({})\n", quoted(&text))
                }
            }
        }
    }

    fn list(&mut self, ordered: bool, start: u64, items: &[ListItem]) -> String {
        let cells: Vec<String> = items
            .iter()
            .map(|item| {
                let body = self.blocks(&item.blocks);
                format!("[{}]", body.trim_end())
            })
            .collect();
        if ordered {
            format!("#enum(start: {start}, {})\n", cells.join(", "))
        } else {
            format!("#list({})\n", cells.join(", "))
        }
    }

    fn callout(&mut self, kind: CalloutKind, blocks: &[Block]) -> String {
        let tone = self.theme.callout(kind).css();
        let wash = self.theme.callout_wash(kind).css();
        let title = format!("{} {}", kind.glyph(), self.labels.of(kind));
        format!(
            "#block(width: 100%, fill: rgb(\"{wash}\"), stroke: (left: 3pt + rgb(\"{tone}\")), \
radius: 3pt, inset: (left: 12pt, right: 10pt, top: 9pt, bottom: 9pt), above: 1em, below: 1em)[\
#text(weight: \"bold\", fill: rgb(\"{tone}\"))[#lit({})]\n\n{body}]\n",
            quoted(&title),
            body = self.blocks(blocks)
        )
    }

    /// 代码块：底色 + 语言标签 + 逐 token 着色。
    ///
    /// 不用 `#raw(.., lang: ..)`：Typst 的语法高亮会把 token 之间的空格吃掉
    /// （`fn main` 变成 `fnmain`），代码直接读不了。这里自己拼：
    ///   - 每个 token 走 `#text(lit(..), fill: ..)`，字符串实参不解析排版标记；
    ///   - 空格换成 `#h(0.55em)`，缩进才不会被 markup 折成一个空格；
    ///   - 行尾 `\` 强制换行，最后一行的 `\` 去掉。
    fn code(&mut self, lang: Option<&str>, text: &str) -> String {
        let mut body = String::new();
        if let Some(lang) = lang {
            // 标签自成一行：`\` 是 Typst 的强制换行，单写 `\n` 只会变成空格
            body.push_str(&format!(
                "#text(lit({}), size: 7.5pt, fill: rgb(\"{}\"))\\\n",
                quoted(lang),
                self.theme.muted.css()
            ));
        }
        let lines = crate::emit::highlight::lines(lang, text);
        for (index, spans) in lines.iter().enumerate() {
            if index > 0 {
                body.push_str("\\\n");
            }
            for span in spans {
                let color = span.color.clone().unwrap_or_else(|| self.theme.ink.css());
                push_code_text(&mut body, &span.text, &color);
            }
        }
        format!(
            "#block(width: 100%, fill: rgb(\"{}\"), radius: 4pt, inset: 10pt, above: 1em, below: 1em)[\
#text(font: \"consolas\", size: {:.1}pt)[{body}]]\n",
            self.theme.inset.css(),
            self.theme.code_pt,
        )
    }

    fn table(&mut self, table: &Table) -> String {
        let columns = table.columns();
        let align: Vec<&str> = (0..columns)
            .map(
                |index| match table.align.get(index).copied().unwrap_or(Align::None) {
                    Align::Center => "center",
                    Align::Right => "right",
                    _ => "left",
                },
            )
            .collect();
        let widths: Vec<String> = column_fractions(table, columns);
        let stroke = format!(
            "(x: 0.5pt + rgb(\"{0}\"), y: 0.5pt + rgb(\"{0}\"))",
            self.theme.stroke.css()
        );

        let mut out = format!(
            "#table(columns: ({}), align: ({}), stroke: {stroke}, inset: (x: 7pt, y: 5pt),\n",
            widths.join(", "),
            align.join(", ")
        );
        if !table.head.is_empty() {
            let mut header = String::from("  table.header(");
            for index in 0..columns {
                let cell = table
                    .head
                    .get(index)
                    .map(|value| self.inlines(value))
                    .unwrap_or_default();
                header.push_str(&format!(
                    "table.cell(fill: rgb(\"{}\"), inset: (x: 7pt, y: 5pt))[#text(weight: \"bold\")[{cell}]], ",
                    self.theme.inset.css()
                ));
            }
            header.push_str("),\n");
            out.push_str(&header);
        }
        for row in &table.rows {
            for index in 0..columns {
                let cell = row
                    .get(index)
                    .map(|value| self.inlines(value))
                    .unwrap_or_default();
                out.push_str(&format!("  [{cell}],\n"));
            }
        }
        out.push_str(")\n");
        out
    }

    fn diagram(&mut self, kind: DiagramKind, source: &str, svg: Option<&str>) -> String {
        let Some(svg) = svg else {
            self.warnings.push(ExportWarning {
                code: "diagram_missing".into(),
                detail: format!("{} 缺少预渲染 SVG，已降级为代码块", kind.id()),
            });
            return self.code(Some(kind.id()), source);
        };
        let path = format!("/assets/{}-{}.svg", kind.id(), self.files.len());
        self.files.push((path.clone(), svg.as_bytes().to_vec()));
        let width = self.content_pt;
        format!(
            "#figure(image(\"{path}\", width: {width:.1}pt), kind: \"image\", supplement: none)\n"
        )
    }

    fn image(&mut self, image: &Image) -> String {
        // 与 DOCX 共用一套来源解析：本地文件、远程 URL、data URL 都落成字节
        let Ok((kind, bytes)) = self.store.load(&image.src) else {
            self.warnings.push(ExportWarning {
                code: "image_missing".into(),
                detail: image.src.clone(),
            });
            return format!(
                "#block[#lit({})]\n",
                quoted(&format!("[图片：{}]", image.alt))
            );
        };
        let ext = match kind {
            assets::Kind::Png => "png",
            assets::Kind::Jpeg => "jpg",
            assets::Kind::Gif => "gif",
            assets::Kind::Svg => "svg",
            assets::Kind::Webp => "webp",
            assets::Kind::Other => {
                self.warnings.push(ExportWarning {
                    code: "image_missing".into(),
                    detail: format!("不支持的图片格式：{}", image.src),
                });
                return String::new();
            }
        };
        let virtual_path = format!("/assets/image-{}.{ext}", self.files.len());
        self.files.push((virtual_path.clone(), bytes));
        // 96dpi 像素 → pt；超过版心按版心宽
        let natural = match kind {
            assets::Kind::Svg => crate::raster::svg_size(&String::from_utf8_lossy(
                &self
                    .files
                    .last()
                    .map(|(_, bytes)| bytes.clone())
                    .unwrap_or_default(),
            ))
            .map(|(w, _)| w * 0.75)
            .unwrap_or(self.content_pt),
            _ => self
                .files
                .last()
                .and_then(|(_, bytes)| image_px(bytes))
                .map(|width| width as f32 * 0.75)
                .unwrap_or(self.content_pt),
        };
        let width = natural.min(self.content_pt);
        format!("#figure(image(\"{virtual_path}\", width: {width:.1}pt), kind: \"image\", supplement: none)\n")
    }

    fn inlines(&mut self, inlines: &[Inline]) -> String {
        let mut out = String::new();
        for inline in inlines {
            out.push_str(&self.inline(inline));
        }
        out
    }

    fn inline(&mut self, inline: &Inline) -> String {
        match inline {
            Inline::Text(text) => lit(text),
            Inline::Code(code) => format!("#raw({})", quoted(code)),
            Inline::Strong(inner) => format!("#strong[{}]", self.inlines(inner)),
            Inline::Emph(inner) => format!("#emph[{}]", self.inlines(inner)),
            Inline::Strike(inner) => format!("#strike[{}]", self.inlines(inner)),
            Inline::Underline(inner) => format!("#underline[{}]", self.inlines(inner)),
            Inline::Mark(inner) => format!("#highlight[{}]", self.inlines(inner)),
            Inline::Sub(inner) => format!("#sub[{}]", self.inlines(inner)),
            Inline::Sup(inner) => format!("#super[{}]", self.inlines(inner)),
            Inline::Link { href, children } => {
                let body = self.inlines(children);
                if is_external(href) {
                    format!("#link({})[{}]", quoted(href), body)
                } else {
                    body
                }
            }
            Inline::Image(image) => self.image(image).trim_end().to_string(),
            Inline::Math(tex) => {
                let converted = math::convert(tex);
                format!("${}$", converted.body)
            }
            Inline::FootnoteRef(label) => match self
                .footnotes
                .iter()
                .find(|(name, _)| name == label)
                .map(|(_, body)| body.clone())
            {
                Some(body) => format!("#footnote[{}]", body.trim_end()),
                None => String::new(),
            },
            Inline::SoftBreak => " ".into(),
            Inline::HardBreak => "#linebreak()\n".into(),
        }
    }
}

/// 代码里的一段文字：空格单独换成水平间距，其余走字符串实参。
fn push_code_text(out: &mut String, text: &str, color: &str) {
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
