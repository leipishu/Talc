//! canvas 块的静态渲染：把 `parseScene` + `sceneSvg` 的非交互分支移植到 Rust。
//!
//! 编辑器与预览只需静态 SVG（交互态由 `ui/ext` 单独负责），因此这里不画选中框
//! 与缩放手柄。输出与 `src/ext/sceneSvg.ts` 逐字节一致，测试用固定样例对拍。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
#[path = "canvas_tests.rs"]
mod canvas_tests;

use crate::model::PreparedCanvas;
use crate::scene::{parse_scene, Element, Scene, PALETTE};

fn escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

fn label(value: &str) -> String {
    if value.is_empty() {
        return String::new();
    }
    let normalized: String = value.split_whitespace().collect::<Vec<_>>().join(" ");
    let chars: Vec<char> = normalized.chars().collect();
    if chars.len() > 28 {
        let head: String = chars[..27].iter().collect();
        escape(&format!("{head}…"))
    } else {
        escape(&normalized)
    }
}

fn tone(element: &Element) -> &'static str {
    PALETTE
        .iter()
        .find(|(name, _)| *name == element.color)
        .map(|(_, hex)| *hex)
        .unwrap_or(PALETTE[0].1)
}

fn shape_style(element: &Element) -> String {
    let color = tone(element);
    format!(" fill=\"{color}\" fill-opacity=\"0.16\" stroke=\"{color}\" stroke-width=\"1.6\"")
}

fn line_style(element: &Element) -> String {
    format!(
        " fill=\"none\" stroke=\"{}\" stroke-width=\"1.8\"",
        tone(element)
    )
}

fn head_style(element: &Element) -> String {
    format!(" fill=\"{}\"", tone(element))
}

fn label_style(centered: bool) -> &'static str {
    if centered {
        " fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\" text-anchor=\"middle\" dominant-baseline=\"middle\""
    } else {
        " fill=\"currentColor\" font-family=\"'PingFang SC','Microsoft YaHei',sans-serif\" font-size=\"15\""
    }
}

fn num(value: f64) -> String {
    if value.fract() == 0.0 && value.abs() < 1e15 {
        format!("{}", value as i64)
    } else {
        format!("{value}")
    }
}

fn caption(body: &str, x: f64, y: f64) -> String {
    if body.is_empty() {
        String::new()
    } else {
        format!(
            "<text x=\"{}\" y=\"{}\"{}>{}</text>",
            num(x),
            num(y),
            label_style(true),
            body
        )
    }
}

fn element_svg(element: &Element) -> String {
    let color = if element.color.is_empty() {
        "accent"
    } else {
        element.color.as_str()
    };
    let head = format!("<g data-color=\"{color}\">");
    match element.shape.as_str() {
        "rect" => {
            let body = label(&element.text);
            let text = caption(
                &body,
                element.x + element.w / 2.0,
                element.y + element.h / 2.0,
            );
            format!(
                "{head}<rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\" rx=\"10\"{}/>{}</g>",
                num(element.x),
                num(element.y),
                num(element.w),
                num(element.h),
                shape_style(element),
                text
            )
        }
        "ellipse" => {
            let body = label(&element.text);
            let text = caption(
                &body,
                element.x + element.w / 2.0,
                element.y + element.h / 2.0,
            );
            format!(
                "{head}<ellipse cx=\"{}\" cy=\"{}\" rx=\"{}\" ry=\"{}\"{}/>{}</g>",
                num(element.x + element.w / 2.0),
                num(element.y + element.h / 2.0),
                num(element.w / 2.0),
                num(element.h / 2.0),
                shape_style(element),
                text
            )
        }
        "arrow" => {
            let body = label(&element.text);
            let text = caption(
                &body,
                (element.x + element.x2) / 2.0,
                (element.y + element.y2) / 2.0 - 8.0,
            );
            let angle = (element.y2 - element.y).atan2(element.x2 - element.x);
            let size = 10.0;
            let left = format!(
                "{},{}",
                num(element.x2 - size * (angle - 0.45).cos()),
                num(element.y2 - size * (angle - 0.45).sin())
            );
            let right = format!(
                "{},{}",
                num(element.x2 - size * (angle + 0.45).cos()),
                num(element.y2 - size * (angle + 0.45).sin())
            );
            format!(
                "{head}<line x1=\"{}\" y1=\"{}\" x2=\"{}\" y2=\"{}\"{}/><polygon points=\"{},{} {} {}\"{}/>{}</g>",
                num(element.x),
                num(element.y),
                num(element.x2),
                num(element.y2),
                line_style(element),
                num(element.x2),
                num(element.y2),
                left,
                right,
                head_style(element),
                text
            )
        }
        _ => {
            let body = label(&element.text);
            format!(
                "{head}<text x=\"{}\" y=\"{}\"{}>{}</text></g>",
                num(element.x),
                num(element.y),
                label_style(false),
                if body.is_empty() { "文本" } else { &body }
            )
        }
    }
}

fn render(scene: &Scene) -> String {
    let parts: String = scene.elements.iter().map(element_svg).collect();
    format!(
        "<svg class=\"ext-canvas__svg\" viewBox=\"0 0 {} {}\" preserveAspectRatio=\"xMidYMid meet\" role=\"img\">{parts}</svg>",
        num(scene.w),
        num(scene.h)
    )
}

/// 一段 canvas 源码 → SVG。解析失败返回 None，由前端按「渲染失败」兜底。
pub fn render_canvas(code: &str) -> Option<String> {
    parse_scene(code).map(|scene| render(&scene))
}

/// 扫正文里所有 canvas 围栏，预渲染成 SVG 清单。
pub fn prepare_canvases(text: &str) -> Vec<PreparedCanvas> {
    let mut out = Vec::new();
    let mut lines = text.lines().peekable();
    while let Some(line) = lines.next() {
        let trimmed = line.trim();
        let fence = trimmed
            .strip_prefix("```")
            .or_else(|| trimmed.strip_prefix("~~~"));
        let Some(lang) = fence else { continue };
        let kind = lang
            .split_whitespace()
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();
        if kind != "canvas" && kind != "whiteboard" {
            continue;
        }
        let mut body = String::new();
        for inner in lines.by_ref() {
            let inner_trim = inner.trim();
            if inner_trim.starts_with("```") || inner_trim.starts_with("~~~") {
                break;
            }
            body.push_str(inner);
            body.push('\n');
        }
        let code = body.trim().to_string();
        if let Some(svg) = render_canvas(&code) {
            out.push(PreparedCanvas { code, svg });
        }
    }
    out
}
