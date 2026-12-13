//! 纸张、页边距与文档前导（`#set` 规则）。

use crate::api::ExportRequest;
use crate::theme::Theme;

/// A4 / Letter 的毫米宽度。
pub(super) fn paper_mm(paper: crate::api::Paper) -> f32 {
    match paper {
        crate::api::Paper::A4 => 210.0,
        crate::api::Paper::Letter => 215.9,
    }
}

pub(super) fn preamble(req: &ExportRequest, theme: &Theme, math_fonts: &[&str]) -> String {
    let paper = match req.options.paper {
        crate::api::Paper::A4 => "a4",
        crate::api::Paper::Letter => "us-letter",
    };
    let margin = req.options.margin_mm;
    let math = if math_fonts.is_empty() {
        "\"microsoft yahei\", \"georgia\"".to_string()
    } else {
        math_fonts
            .iter()
            .map(|name| format!("\"{name}\""))
            .collect::<Vec<_>>()
            .join(", ")
    };
    let numbering = if req.options.page_numbers {
        "numbering: \"1\","
    } else {
        ""
    };
    let mut out = format!(
        "// 文本一律走 `lit`：它把字符串原样排出来，正文里的 * _ # 都不用转义\n\
#let lit(body) = body\n\
// 字体名必须小写：Typst 的 FontBook 按小写建索引，混合大小写会选不到字体\n\
#set page(paper: \"{paper}\", margin: (x: {margin}mm, y: {margin}mm), {numbering})\n\
#set text(font: (\"microsoft yahei\", \"georgia\"), size: {size:.1}pt, lang: \"zh\")\n\
#set par(justify: true, leading: 0.86em, spacing: 1.05em)\n\
// Typst 0.15 的公式不吃外层 `#set text`：数学内容按基础样式排版，\n\
// 不显式给一遍字体就会报 no-font-could-be-found。\n\
#show math.equation: set text(font: ({math}))\n\
#set heading(numbering: none)\n",
        size = theme.body_pt
    );
    for level in 1..=6u8 {
        out.push_str(&format!(
            "#show heading.where(level: {level}): set text(size: {:.1}pt, weight: \"bold\", fill: rgb(\"{}\"))\n\
#show heading.where(level: {level}): set block(above: 1.3em, below: 0.6em)\n",
            theme.heading_pt(level),
            theme.ink_strong.css()
        ));
    }
    out
}
