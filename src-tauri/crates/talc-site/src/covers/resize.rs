//! 调整封面大小：按目标尺寸居中裁剪（cover 方式）后缩放，不拉伸变形。
//! 支持 jpg / jpeg / png / webp；原图先备份到 `.talc/backup`，再覆盖写回同一路径。

use std::io::Cursor;
use std::path::Path;

use image::codecs::jpeg::JpegEncoder;
use image::codecs::webp::WebPEncoder;
use image::imageops::FilterType;
use image::{DynamicImage, ExtendedColorType, ImageEncoder, ImageFormat};
use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use super::manage::cover_folder;
use super::resolve::join_url;
use super::write::backup_file;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverResizeResult {
    pub path: String,
    pub url: String,
    pub width: u32,
    pub height: u32,
    #[ts(type = "number")]
    pub bytes: u64,
    /// 原图备份相对仓库根的路径。
    pub backup: String,
}

fn encode(image: &DynamicImage, ext: &str) -> Result<Vec<u8>> {
    let mut out: Vec<u8> = Vec::new();
    let failed =
        |err: image::ImageError| AppError::new(codes::COVER_UNSUPPORTED_IMAGE, err.to_string());
    match ext {
        "jpg" | "jpeg" => {
            JpegEncoder::new_with_quality(&mut out, 88)
                .encode_image(&image.to_rgb8())
                .map_err(failed)?;
        }
        "png" => {
            image
                .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
                .map_err(failed)?;
        }
        "webp" => {
            let rgba = image.to_rgba8();
            WebPEncoder::new_lossless(&mut out)
                .write_image(
                    rgba.as_raw(),
                    rgba.width(),
                    rgba.height(),
                    ExtendedColorType::Rgba8,
                )
                .map_err(failed)?;
        }
        _ => return Err(AppError::new(codes::COVER_UNSUPPORTED_IMAGE, ext)),
    }
    Ok(out)
}

/// 把封面图调整到 `width × height`：先按目标比例居中裁剪，再缩放到精确尺寸。
pub fn resize_cover(root: &Path, path: &str, width: u32, height: u32) -> Result<CoverResizeResult> {
    if !(16..=8192).contains(&width) || !(16..=8192).contains(&height) {
        return Err(AppError::new(
            codes::COVER_CONFIG_INVALID,
            "size out of range",
        ));
    }
    let (path, folder) = cover_folder(root, path)?;
    let full = root.join(&path);
    if !full.is_file() {
        return Err(AppError::new(codes::FILE_NOT_FOUND, path));
    }
    let name = path.rsplit('/').next().unwrap_or(&path);
    let ext = name
        .rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
        return Err(AppError::new(codes::COVER_UNSUPPORTED_IMAGE, ext));
    }
    let bytes = std::fs::read(&full).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    let decoded = image::load_from_memory(&bytes)
        .map_err(|err| AppError::new(codes::COVER_UNSUPPORTED_IMAGE, err.to_string()))?;
    let resized = decoded.resize_to_fill(width, height, FilterType::Lanczos3);
    let encoded = encode(&resized, &ext)?;
    let backup = backup_file(root, &path)?;
    std::fs::write(&full, &encoded).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(CoverResizeResult {
        url: join_url(&folder.url, name),
        path,
        width,
        height,
        bytes: encoded.len() as u64,
        backup,
    })
}
