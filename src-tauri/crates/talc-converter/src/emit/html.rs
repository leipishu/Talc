//! 独立 HTML：单文件、无脚本、可直接双击打开或丢进静态站。

use std::collections::HashMap;

use base64::Engine;

use crate::api::{CalloutLabels, ExportRequest, ExportWarning};
use crate::assets::{self, Store};
use crate::ir::{self, Align, Block, CalloutKind, Document, Inline, Table};
use crate::theme::Theme;

use super::html_css;
use super::html_util::{align_attr, escape, file_stem, safe_href, strip_xml_header};

pub fn render(
    doc: &Document,
    req: &ExportRequest,
    theme: &Theme,
    warnings: &mut Vec<ExportWarning>,
) -> String {
    let root = req.root.as_deref().map(std::path::Path::new);
    let store = Store::new(std::path::Path::new(&req.path), root);
    let mut ctx = Ctx {
        store,
        labels: &req.options.labels,
        embed: req.options.embed_images,
        headings: Vec::new(),
        slugs: HashMap::new(),
        footnotes: Vec::new(),
        warnings,
    };

    // 脚注编号按"定义出现的顺序"先排好：正文里的引用可能出现在定义之前，
    // 边渲染边编号会让前面的引用拿不到号。
    ctx.collect_footnotes(&doc.blocks);
    let body = ctx.blocks(&doc.blocks);
    let footnotes = ctx.footnote_section();
    let title = doc
        .title
        .clone()
        .or_else(|| file_stem(&req.path))
        .unwrap_or_else(|| "Talc 导出".into());
    let toc = if req.options.toc {
        ctx.toc()
    } else {
        String::new()
    };

    let css = html_css::stylesheet(theme, req.options.paper, req.options.margin_mm);
    let extra = req.options.extra_css.clone().unwrap_or_default();

    format!(
        "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n\
<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n\
<meta name=\"generator\" content=\"Talc\">\n<title>{title}</title>\n\
<style>\n{css}\n{extra}\n</style>\n</head>\n<body>\n<article class=\"doc\">\n\
{toc}{body}{footnotes}</article>\n</body>\n</html>\n",
        title = escape(&title),
    )
}

struct Ctx<'a> {
    store: Store,
    labels: &'a CalloutLabels,
    embed: bool,
    headings: Vec<(u8, String, String)>,
    slugs: HashMap<String, usize>,
    footnotes: Vec<(String, String)>,
    warnings: &'a mut Vec<ExportWarning>,
}

impl Ctx<'_> {
    fn collect_footnotes(&mut self, blocks: &[Block]) {
        for block in blocks {
            match block {
                Block::FootnoteDef { label, .. } => {
                    self.footnotes.push((label.clone(), String::new()));
                }
                Block::Quote(inner) | Block::Callout { blocks: inner, .. } => {
                    self.collect_footnotes(inner);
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
            Block::Heading { level, text } => {
                let plain = ir::flatten(text);
                let id = self.unique_slug(&plain);
                self.headings.push((*level, id.clone(), plain));
                format!(
                    "<h{level} id=\"{id}\">{}</h{level}>\n",
                    self.inlines(text),
                    level = level,
                    id = id
                )
            }
            Block::Para(inlines) => {
                if inlines.is_empty() {
                    String::new()
                } else {
                    format!("<p>{}</p>\n", self.inlines(inlines))
                }
            }
            Block::List {
                ordered,
                start,
                tight,
                items,
            } => self.list(*ordered, *start, *tight, items),
            Block::Quote(inner) => format!("<blockquote>\n{}</blockquote>\n", self.blocks(inner)),
            Block::Callout { kind, blocks } => self.callout(*kind, blocks),
            Block::Code { lang, text } => {
                // 颜色直接写进 span 的 style：单文件产物不该再依赖一份主题 CSS，
                // 三个后端也共用同一份高亮结果（见 emit::highlight）
                let label = lang
                    .as_ref()
                    .map(|lang| format!("<span class=\"code-lang\">{}</span>", escape(lang)))
                    .unwrap_or_default();
                let mut body = String::new();
                for (index, spans) in crate::emit::highlight::lines(lang.as_deref(), text)
                    .iter()
                    .enumerate()
                {
                    if index > 0 {
                        body.push('\n');
                    }
                    for span in spans {
                        match &span.color {
                            Some(color) => body.push_str(&format!(
                                "<span style=\"color:{color}\">{}</span>",
                                escape(&span.text)
                            )),
                            None => body.push_str(&escape(&span.text)),
                        }
                    }
                }
                format!("<pre class=\"code\">{label}<code>{body}</code></pre>\n")
            }
            Block::Table(table) => self.table(table),
            Block::Rule => "<hr>\n".into(),
            Block::Math { tex, display } => {
                let tag = if *display { "div" } else { "span" };
                format!(
                    "<{tag} class=\"math{block}\">{}</{tag}>\n",
                    self.math(tex, *display),
                    block = if *display { " math--block" } else { "" },
                    tag = tag
                )
            }
            Block::Diagram { kind, source, svg } => match svg {
                Some(svg) => format!(
                    "<figure class=\"diagram diagram--{}\">\n{}</figure>\n",
                    kind.id(),
                    strip_xml_header(svg)
                ),
                None => {
                    self.warnings.push(ExportWarning {
                        code: "diagram_missing".into(),
                        detail: format!("{} 块缺少预渲染 SVG", kind.id()),
                    });
                    format!("<pre><code>{}</code></pre>\n", escape(source))
                }
            },
            Block::Image(image) => {
                format!("<figure class=\"image\">{}</figure>\n", self.image(image))
            }
            Block::FootnoteDef { label, blocks } => {
                let body = self.blocks(blocks);
                if let Some(slot) = self.footnotes.iter_mut().find(|(name, _)| name == label) {
                    slot.1 = body;
                }
                String::new()
            }
            // 解析阶段已经按白名单重建过，这里原样输出即可
            Block::Html(raw) => format!("{raw}\n"),
        }
    }

    fn list(&mut self, ordered: bool, start: u64, tight: bool, items: &[ir::ListItem]) -> String {
        let open = if ordered {
            format!("<ol start=\"{start}\">")
        } else {
            "<ul>".to_string()
        };
        let close = if ordered { "</ol>" } else { "</ul>" };
        let mut out = format!("{open}\n");
        for item in items {
            let inner = if tight {
                let mut text = String::new();
                for block in &item.blocks {
                    match block {
                        Block::Para(inlines) => text.push_str(&self.inlines(inlines)),
                        other => text.push_str(&self.block(other)),
                    }
                }
                text
            } else {
                self.blocks(&item.blocks)
            };
            out.push_str(&format!("<li>{inner}</li>\n"));
        }
        out.push_str(close);
        out.push('\n');
        out
    }

    fn callout(&mut self, kind: CalloutKind, blocks: &[Block]) -> String {
        let label = kind.id();
        let glyph = kind.glyph();
        format!(
            "<div class=\"callout callout--{label}\">\n\
<div class=\"callout__title\">{glyph} {title}</div>\n{body}</div>\n",
            title = escape(self.labels.of(kind)),
            body = self.blocks(blocks)
        )
    }

    fn table(&mut self, table: &Table) -> String {
        let columns = table.columns();
        let mut out = String::from("<div class=\"table-wrap\"><table>\n");
        if !table.head.is_empty() {
            out.push_str("<thead><tr>");
            for index in 0..columns {
                let align = align_attr(table.align.get(index).copied().unwrap_or(Align::None));
                let cell = table.head.get(index);
                out.push_str(&format!(
                    "<th{align}>{}</th>",
                    cell.map(|value| self.inlines(value)).unwrap_or_default()
                ));
            }
            out.push_str("</tr></thead>\n");
        }
        if !table.rows.is_empty() {
            out.push_str("<tbody>\n");
            for row in &table.rows {
                out.push_str("<tr>");
                for index in 0..columns {
                    let align = align_attr(table.align.get(index).copied().unwrap_or(Align::None));
                    let cell = row.get(index);
                    out.push_str(&format!(
                        "<td{align}>{}</td>",
                        cell.map(|value| self.inlines(value)).unwrap_or_default()
                    ));
                }
                out.push_str("</tr>\n");
            }
            out.push_str("</tbody>\n");
        }
        out.push_str("</table></div>\n");
        out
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
            Inline::Text(text) => escape(text),
            Inline::Code(code) => format!("<code>{}</code>", escape(code)),
            Inline::Strong(inner) => format!("<strong>{}</strong>", self.inlines(inner)),
            Inline::Emph(inner) => format!("<em>{}</em>", self.inlines(inner)),
            Inline::Strike(inner) => format!("<del>{}</del>", self.inlines(inner)),
            Inline::Underline(inner) => format!("<u>{}</u>", self.inlines(inner)),
            Inline::Mark(inner) => format!("<mark>{}</mark>", self.inlines(inner)),
            Inline::Sub(inner) => format!("<sub>{}</sub>", self.inlines(inner)),
            Inline::Sup(inner) => format!("<sup>{}</sup>", self.inlines(inner)),
            Inline::Link { href, children } => {
                let body = self.inlines(children);
                if safe_href(href) {
                    format!("<a href=\"{}\">{body}</a>", escape(href))
                } else {
                    body
                }
            }
            Inline::Image(image) => self.image(image),
            Inline::Math(tex) => format!("<span class=\"math\">{}</span>", self.math(tex, false)),
            Inline::FootnoteRef(label) => {
                let index = self
                    .footnotes
                    .iter()
                    .position(|(name, _)| name == label)
                    .map(|at| at + 1);
                match index {
                    Some(number) => {
                        format!("<sup class=\"fn-ref\"><a href=\"#fn-{number}\">{number}</a></sup>")
                    }
                    None => String::new(),
                }
            }
            Inline::SoftBreak => "\n".into(),
            Inline::HardBreak => "<br>\n".into(),
        }
    }

    /// 公式：TeX → MathML。浏览器原生排版，单文件里不需要任何字体或脚本。
    ///
    /// 不走 KaTeX 的视觉版：那份 HTML 依赖它的 woff2 字体，字体缺席时字形会
    /// 叠在一起，比"排版朴素一点"糟糕得多。Word/PDF 那边是真正的公式对象，
    /// 不经过这里。
    fn math(&mut self, tex: &str, display: bool) -> String {
        use latex2mathml::DisplayStyle;
        let style = if display {
            DisplayStyle::Block
        } else {
            DisplayStyle::Inline
        };
        match latex2mathml::latex_to_mathml(tex, style) {
            Ok(mathml) => mathml,
            Err(error) => {
                self.warnings.push(ExportWarning {
                    code: "math_plain".into(),
                    detail: format!("{error}: {}", tex.chars().take(60).collect::<String>()),
                });
                format!("<code class=\"math-tex\">{}</code>", escape(tex))
            }
        }
    }

    fn image(&mut self, image: &ir::Image) -> String {
        let alt = escape(&image.alt);
        if assets::is_remote(&image.src) {
            return format!("<img src=\"{}\" alt=\"{alt}\">", escape(&image.src));
        }
        if self.embed {
            if let Ok((path, bytes)) = self.store.read(&image.src) {
                let kind = assets::Kind::of(&path);
                let data = base64::engine::general_purpose::STANDARD.encode(bytes);
                return format!(
                    "<img src=\"data:{};base64,{data}\" alt=\"{alt}\">",
                    kind.mime()
                );
            }
        }
        self.warnings.push(ExportWarning {
            code: "image_missing".into(),
            detail: image.src.clone(),
        });
        format!("<span class=\"image-missing\">{alt}</span>",)
    }

    fn unique_slug(&mut self, text: &str) -> String {
        let base = ir::slug(text);
        let base = if base.is_empty() {
            "section".to_string()
        } else {
            base
        };
        let counter = self.slugs.entry(base.clone()).or_insert(0);
        *counter += 1;
        if *counter == 1 {
            base
        } else {
            format!("{base}-{}", *counter)
        }
    }

    fn footnote_section(&mut self) -> String {
        if self.footnotes.is_empty() {
            return String::new();
        }
        let mut out = String::from("<section class=\"footnotes\">\n<ol>\n");
        for (index, (_, body)) in self.footnotes.iter().enumerate() {
            out.push_str(&format!("<li id=\"fn-{}\">{body}</li>\n", index + 1));
        }
        out.push_str("</ol>\n</section>\n");
        out
    }

    fn toc(&self) -> String {
        let items: Vec<&(u8, String, String)> = self
            .headings
            .iter()
            .filter(|(level, _, _)| *level <= 3)
            .collect();
        if items.len() < 2 {
            return String::new();
        }
        let mut out = String::from("<nav class=\"toc\">\n<ol>\n");
        for (level, id, text) in items {
            out.push_str(&format!(
                "<li class=\"toc__l{level}\"><a href=\"#{id}\">{}</a></li>\n",
                escape(text)
            ));
        }
        out.push_str("</ol>\n</nav>\n");
        out
    }
}
