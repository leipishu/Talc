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

impl ImageBox {
    pub fn emu(&self) -> (u32, u32) {
        (
            self.px.0.saturating_mul(EMU_PER_PX),
            self.px.1.saturating_mul(EMU_PER_PX),
        )
    }
}

/// 图表：前端已经用 Canvas 按 2 倍栅格化成 PNG，这里只读尺寸。
pub fn from_png(bytes: &[u8]) -> Result<ImageBox, String> {
    dimensions(bytes).map_err(|_| "PNG 数据无效".to_string())
}

pub fn load(store: &Store, src: &str) -> Result<ImageBox, ()> {
    // `Store::load` 同时覆盖本地文件、远程 URL 与 data URL：Word 里没有
    // "链接图片"这回事，三种来源都必须落成字节。
    let (kind, bytes) = store.load(src).map_err(|_| ())?;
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
}
