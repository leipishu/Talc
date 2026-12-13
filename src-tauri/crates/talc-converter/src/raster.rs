//! SVG → PNG。
//!
//! DOCX 只吃位图：Word 对 SVG 的支持依赖版本与「另存为 PDF」的路径，图表嵌 PNG
//! 最稳。PDF 那边直接嵌 SVG（矢量），不经过这里。

use std::sync::OnceLock;

use resvg::usvg::{FontResolver, FontdbResolver, Options, Resolvers, Tree};

/// 系统字体只扫一次：`FontdbResolver::system()` 是惰性的，第一次真正用到
/// 字体时才扫盘，之后整棵树的渲染都复用同一份索引。
fn resolvers() -> &'static Resolvers<'static> {
    static RESOLVERS: OnceLock<Resolvers<'static>> = OnceLock::new();
    RESOLVERS.get_or_init(|| {
        let font: &'static dyn FontResolver = Box::leak(Box::new(FontdbResolver::system()));
        Resolvers {
            font,
            ..Default::default()
        }
    })
}

fn options() -> &'static Options {
    static OPTIONS: OnceLock<Options> = OnceLock::new();
    OPTIONS.get_or_init(|| Options {
        // 导出的图来自白板与 mermaid，标签多半是中文：默认字体族给一个中文字体，
        // 免得 SVG 里没写 font-family 的文本掉成方框。
        font_family: "Microsoft YaHei".to_string(),
        ..Default::default()
    })
}

pub struct Raster {
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// 按 `scale` 倍栅格化。`scale = 2.0` 大致对应 192dpi，打印够用。
pub fn svg_to_png(svg: &str, scale: f32) -> Result<Raster, String> {
    let tree = Tree::from_str(svg, options(), resolvers()).map_err(|error| error.to_string())?;
    let size = tree.size();
    let width = (size.width() * scale).round().max(1.0) as u32;
    let height = (size.height() * scale).round().max(1.0) as u32;

    let mut pixmap =
        resvg::tiny_skia::Pixmap::new(width, height).ok_or_else(|| "位图尺寸无效".to_string())?;
    resvg::render(
        &tree,
        resvg::tiny_skia::Transform::from_scale(scale, scale),
        &mut pixmap.as_mut(),
    );

    let png = pixmap.encode_png().map_err(|error| error.to_string())?;
    Ok(Raster { png, width, height })
}

/// 预热：把系统字体索引建起来。`FontdbResolver::system()` 是惰性的，
/// 第一次栅格化才会扫盘（几百毫秒）；导出前先垫一次，用户点按钮时就不用等。
pub fn warm() {
    // 必须带一段文字：resvg 的字体索引是"第一次排字"时才建的，
    // 只画一个矩形不会触发扫盘，预热就白做了。
    const SAMPLE: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#000"/><text x="4" y="14" font-size="10" fill="#fff">Talc 预热</text></svg>"##;
    let _ = svg_to_png(SAMPLE, 1.0);
}

/// SVG 的自然尺寸（像素）。用来算 DOCX 里的显示宽度。
#[allow(dead_code)] // PDF 后端按版心缩放矢量图时会用
pub fn svg_size(svg: &str) -> Option<(f32, f32)> {
    let tree = Tree::from_str(svg, options(), resolvers()).ok()?;
    let size = tree.size();
    Some((size.width(), size.height()))
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    const SQUARE: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#5e7a66"/></svg>"##;

    #[test]
    fn rasterizes_at_requested_scale() {
        let raster = svg_to_png(SQUARE, 2.0).expect("raster");
        assert_eq!(raster.width, 80);
        assert_eq!(raster.height, 40);
        assert!(raster.png.starts_with(&[137, 80, 78, 71]));
    }

    /// 只验证"能连续渲染、不炸"：耗时断言在 debug 构建下没有意义，
    /// 真实数字看 `cargo run --release --example fixtures`。
    #[test]
    fn raster_repeats() {
        warm();
        let svg = std::fs::read_to_string(
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../../test/export/assets/mermaid-1.svg"),
        )
        .unwrap_or_else(|_| SQUARE.to_string());
        let started = std::time::Instant::now();
        for _ in 0..5 {
            let _ = svg_to_png(&svg, 2.0).expect("raster");
        }
        let per = started.elapsed().as_millis() / 5;
        eprintln!("每张 {per} ms（debug 构建）");
    }

    #[test]
    fn reports_natural_size() {
        let size = svg_size(SQUARE).expect("size");
        assert!((size.0 - 40.0).abs() < 0.5);
    }
}
