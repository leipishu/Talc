//! 图片：读盘、转 PNG、算尺寸。
//!
//! Word 只吃位图，且 docx-rs 的 `Pic` 只认 PNG。webp/gif/svg 一律先转 PNG，
//! 转换失败就降级成文字，不让导出整体失败。

use crate::assets::{Kind, Store};

use super::super::super::raster;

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

/// 图表：SVG 按 2 倍栅格化（约 192dpi），够打印。
pub fn from_svg(svg: &str) -> Result<ImageBox, String> {
    let raster = raster::svg_to_png(svg, 2.0)?;
    Ok(ImageBox {
        png: raster.png,
        px: (raster.width, raster.height),
    })
}

pub fn load(store: &Store, src: &str) -> Result<ImageBox, ()> {
    // `Store::load` 同时覆盖本地文件、远程 URL 与 data URL：Word 里没有
    // "链接图片"这回事，三种来源都必须落成字节。
    let (kind, bytes) = store.load(src).map_err(|_| ())?;
    match kind {
        Kind::Png => dimensions(&bytes),
        Kind::Jpeg | Kind::Gif | Kind::Webp | Kind::Other => transcode(&bytes),
        Kind::Svg => {
            let text = String::from_utf8(bytes).map_err(|_| ())?;
            from_svg(&text).map_err(|_| ())
        }
    }
}

fn dimensions(png: &[u8]) -> Result<ImageBox, ()> {
    let size = image::ImageReader::new(std::io::Cursor::new(png))
        .with_guessed_format()
        .map_err(|_| ())?
        .into_dimensions()
        .map_err(|_| ())?;
    Ok(ImageBox {
        png: png.to_vec(),
        px: size,
    })
}

/// 其它格式统一转 PNG。`image` 解码失败就当这张图不存在。
fn transcode(bytes: &[u8]) -> Result<ImageBox, ()> {
    let image = image::load_from_memory(bytes).map_err(|_| ())?;
    let px = (image.width(), image.height());
    let mut png = Vec::new();
    image
        .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
        .map_err(|_| ())?;
    Ok(ImageBox { png, px })
}
