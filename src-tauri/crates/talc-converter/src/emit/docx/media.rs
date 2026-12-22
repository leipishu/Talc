//! 图片：读盘、转 PNG、算尺寸。
//!
//! Word 只吃位图，且 docx-rs 的 `Pic` 只认 PNG。PNG 直接读 IHDR，JPEG 解码后
//! 转 PNG；SVG 与其它格式降级成占位文字，不让导出整体失败（SVG 图表由前端
//! Canvas 预栅格化成 PNG 传入）。

use crate::assets::{Kind, Store};

/// 9525 EMU = 1px（96dpi）
const EMU_PER_PX: u32 = 9525;

pub struct ImageBox {
    pub png: Vec<u8>,
    pub px: (u32, u32),
}

/// 居中图片段落：按给定的 EMU 尺寸嵌入 PNG。
pub fn image_paragraph(image: &ImageBox, w: u32, h: u32) -> docx_rs::Paragraph {
    use docx_rs::{AlignmentType, Paragraph, Run};
    let pic =
        docx_rs::Pic::new_with_dimensions(image.png.clone(), image.px.0, image.px.1).size(w, h);
    Paragraph::new()
        .align(AlignmentType::Center)
        .add_run(Run::new().add_image(pic))
}

/// 按 96dpi 的自然尺寸等比缩进 `max_w × max_h`（EMU）。
///
/// 小图保持原样，不放大；宽图按宽度缩，长图按高度缩。Word 里图片撑满
/// 整页会把正文挤得支离破碎，所以上限由调用方按版心比例给出。
pub fn fit(px: (u32, u32), max_w: u64, max_h: u64) -> (u32, u32) {
    let natural_w = u64::from(px.0.max(1)) * u64::from(EMU_PER_PX);
    let natural_h = u64::from(px.1.max(1)) * u64::from(EMU_PER_PX);
    let scale = (max_w as f64 / natural_w as f64)
        .min(max_h as f64 / natural_h as f64)
        .min(1.0);
    let w = ((natural_w as f64 * scale).round() as u64).max(1);
    let h = ((natural_h as f64 * scale).round() as u64).max(1);
    (
        w.min(u64::from(u32::MAX)) as u32,
        h.min(u64::from(u32::MAX)) as u32,
    )
}

/// 图表：前端已经用 Canvas 按 2 倍栅格化成 PNG，这里只读尺寸。
pub fn from_png(bytes: &[u8]) -> Result<ImageBox, String> {
    dimensions(bytes).map_err(|_| "PNG 数据无效".to_string())
}

pub fn load(store: &Store, src: &str) -> Result<ImageBox, ()> {
    // `Store::load` 同时覆盖本地文件、远程 URL 与 data URL：Word 里没有
    // "链接图片"这回事，三种来源都必须落成字节。
    let (kind, bytes) = store.load_raster(src).map_err(|_| ())?;
    match kind {
        Kind::Png => dimensions(&bytes),
        Kind::Jpeg => transcode(&bytes),
        // 不再内置 SVG 栅格化器与额外解码器：这些格式在 Word 里降级为占位。
        Kind::Gif | Kind::Webp | Kind::Svg | Kind::Other => Err(()),
    }
}

fn dimensions(png: &[u8]) -> Result<ImageBox, ()> {
    const SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
    if png.len() < 24 || &png[..8] != SIGNATURE || &png[12..16] != b"IHDR" {
        return Err(());
    }
    let width = u32::from_be_bytes([png[16], png[17], png[18], png[19]]);
    let height = u32::from_be_bytes([png[20], png[21], png[22], png[23]]);
    if width == 0 || height == 0 {
        return Err(());
    }
    Ok(ImageBox {
        png: png.to_vec(),
        px: (width, height),
    })
}

/// JPEG 解码后转 PNG。解码失败就当这张图不存在。
fn transcode(bytes: &[u8]) -> Result<ImageBox, ()> {
    use zune_jpeg::zune_core::colorspace::ColorSpace;
    let mut decoder = zune_jpeg::JpegDecoder::new(std::io::Cursor::new(bytes));
    let pixels = decoder.decode().map_err(|_| ())?;
    let info = decoder.info().ok_or(())?;
    let color = match decoder.output_colorspace().ok_or(())? {
        ColorSpace::RGB => png::ColorType::Rgb,
        ColorSpace::Luma => png::ColorType::Grayscale,
        _ => return Err(()),
    };
    let mut out = Vec::new();
    {
        let mut encoder =
            png::Encoder::new(&mut out, u32::from(info.width), u32::from(info.height));
        encoder.set_color(color);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(|_| ())?;
        writer.write_image_data(&pixels).map_err(|_| ())?;
        writer.finish().map_err(|_| ())?;
    }
    Ok(ImageBox {
        png: out,
        px: (u32::from(info.width), u32::from(info.height)),
    })
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    /// 1×1 透明 PNG。
    const PNG_1X1: &[u8] = &[
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
        0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
        0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00,
        0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
        0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ];

    #[test]
    fn reads_png_dimensions_from_ihdr() {
        let image = from_png(PNG_1X1).expect("png");
        assert_eq!(image.px, (1, 1));
    }

    #[test]
    fn rejects_broken_png() {
        assert!(from_png(b"not a png").is_err());
    }

    #[test]
    fn fit_scales_wide_image_to_width_cap() {
        let (w, h) = fit((2000, 1000), 6_000_000, 10_000_000);
        assert_eq!((w, h), (6_000_000, 3_000_000));
    }

    #[test]
    fn fit_scales_tall_image_to_height_cap() {
        let (w, h) = fit((1000, 4000), 6_000_000, 10_000_000);
        assert_eq!((w, h), (2_500_000, 10_000_000));
    }

    #[test]
    fn fit_keeps_small_image_at_natural_size() {
        let (w, h) = fit((100, 50), 6_000_000, 10_000_000);
        assert_eq!((w, h), (952_500, 476_250));
    }
}
