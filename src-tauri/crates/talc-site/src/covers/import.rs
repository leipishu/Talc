//! 把本地图片导入封面文件夹：校验类型与体积，按文件夹约定落盘，重名加序号。

use std::path::Path;

use talc_core::{codes, AppError, Result};

use super::config::{load_config, normalize_relative};
use super::folders::derive_folders;
use super::image;
use super::resolve::{is_image_name, join_url};
use super::CoverImage;
use crate::assets::asset_dirs;

const MAX_IMPORT_BYTES: u64 = 25 * 1024 * 1024;

fn safe_file_name(input: &str) -> String {
    let name = input.rsplit(['/', '\\']).next().unwrap_or(input).trim();
    let cleaned: String = name
        .chars()
        .map(|ch| {
            if ch.is_alphanumeric() || matches!(ch, '-' | '_' | '.') {
                ch
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('.').to_string();
    if trimmed.is_empty() {
        "cover".to_string()
    } else {
        trimmed
    }
}

/// 把一张本地图片复制进封面文件夹，重名自动加序号。返回入库后的图片信息。
pub fn import_cover(root: &Path, from: &str, folder: &str) -> Result<CoverImage> {
    let source = Path::new(from);
    let meta =
        std::fs::metadata(source).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    if !meta.is_file() {
        return Err(AppError::new(codes::COVER_CONFIG_INVALID, "not a file"));
    }
    if meta.len() > MAX_IMPORT_BYTES {
        return Err(AppError::new(codes::COVER_CONFIG_INVALID, "file too large"));
    }
    let raw_name = source
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_default();
    if !is_image_name(&raw_name) {
        return Err(AppError::new(
            codes::COVER_CONFIG_INVALID,
            "unsupported image",
        ));
    }

    let config = load_config(root);
    let assets = asset_dirs(root);
    let folders = derive_folders(root, &assets, &config.groups);
    let folder = normalize_relative(folder)
        .ok_or_else(|| AppError::new(codes::COVER_CONFIG_INVALID, "unknown folder"))?;
    let Some(target) = folders.iter().find(|item| item.path == folder) else {
        return Err(AppError::new(codes::COVER_CONFIG_INVALID, "unknown folder"));
    };

    let bytes = std::fs::read(source).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    std::fs::create_dir_all(root.join(&target.path))
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;

    let base = safe_file_name(&raw_name);
    let (stem, ext) = base
        .rsplit_once('.')
        .map(|(stem, ext)| (stem.to_string(), ext.to_ascii_lowercase()))
        .unwrap_or((base.clone(), String::new()));
    let mut name = if ext.is_empty() {
        stem.clone()
    } else {
        format!("{stem}.{ext}")
    };
    let mut suffix = 2;
    while root.join(&target.path).join(&name).exists() {
        name = format!("{stem}-{suffix}.{ext}");
        suffix += 1;
    }
    let dest = root.join(&target.path).join(&name);
    std::fs::write(&dest, &bytes).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    let dims = image::size(&dest);
    Ok(CoverImage {
        name: name.clone(),
        path: format!("{}/{}", target.path, name),
        url: join_url(&target.url, &name),
        bytes: bytes.len() as u64,
        width: dims.map(|(width, _)| width),
        height: dims.map(|(_, height)| height),
        used_by: Vec::new(),
    })
}
