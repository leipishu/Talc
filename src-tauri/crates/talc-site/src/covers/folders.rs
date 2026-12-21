//! 封面文件夹：从静态资源目录推导封面池，并列出其中的图片。
//!
//! 文件夹 = `asset_dirs` 里真实存在的静态目录 + 它们下面的惯例子目录
//! （`covers` / `cover` / `banners` / `thumbnails`，不存在也列出来作为上传落点）
//! + 扫描组额外配置的目录。只列目录直属图片，不递归。

use std::path::Path;

use super::config::normalize_relative;
use super::image;
use super::resolve::{is_cover_candidate, is_image_name, join_url, url_for_path};
use super::{CoverImage, ScanGroup};
use crate::assets::AssetDir;

/// 静态目录下按惯例放置封面的子目录。
const CONVENTION_DIRS: [&str; 4] = ["covers", "cover", "banners", "thumbnails"];

pub(crate) struct FolderDef {
    pub path: String,
    pub url: String,
    pub exists: bool,
    pub keywords: Vec<String>,
}

fn add_folder(root: &Path, out: &mut Vec<FolderDef>, path: String, url: String) {
    if path.is_empty() || out.iter().any(|item| item.path == path) {
        return;
    }
    let exists = root.join(&path).is_dir();
    out.push(FolderDef {
        path,
        url,
        exists,
        keywords: Vec::new(),
    });
}

/// 惯例封面目录下已存在的主题子目录（如 `covers/tech`、`covers/travel`）也算封面文件夹。
fn add_children(root: &Path, out: &mut Vec<FolderDef>, base: &str, sub: &str, asset_url: &str) {
    let dir = format!("{base}/{sub}");
    let Ok(entries) = std::fs::read_dir(root.join(&dir)) else {
        return;
    };
    let mut names: Vec<String> = entries
        .flatten()
        .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| !name.starts_with('.'))
        .collect();
    names.sort();
    for name in names {
        let url = join_url(&join_url(asset_url, sub), &name);
        add_folder(root, out, format!("{dir}/{name}"), url);
    }
}

/// 推导封面文件夹清单。保持稳定顺序：静态目录及其子目录在前，配置目录在后。
pub(crate) fn derive_folders(
    root: &Path,
    assets: &[AssetDir],
    groups: &[ScanGroup],
) -> Vec<FolderDef> {
    let mut out: Vec<FolderDef> = Vec::new();
    for asset in assets {
        let base = asset.path.trim_end_matches('/').to_string();
        // 站点根目录（url 为空，如 `public` / `static`）放的是 favicon、robots 等杂项，
        // 不作为封面文件夹；只收带 URL 前缀的图片目录（如 `static/images`）。
        if root.join(&base).is_dir() && !asset.url.trim().is_empty() {
            add_folder(root, &mut out, base.clone(), asset.url.clone());
        }
        for sub in CONVENTION_DIRS {
            let url = join_url(&asset.url, sub);
            add_folder(root, &mut out, format!("{base}/{sub}"), url);
            add_children(root, &mut out, &base, sub, &asset.url);
        }
    }
    for group in groups {
        for raw in &group.cover_folders {
            if let Some(path) = normalize_relative(raw) {
                let url = url_for_path(&path, assets).unwrap_or_else(|| format!("/{path}"));
                add_folder(root, &mut out, path, url);
            }
        }
    }
    for group in groups {
        for (folder, words) in &group.folder_keywords {
            if let Some(def) = out.iter_mut().find(|item| &item.path == folder) {
                def.keywords.extend(words.iter().cloned());
            }
        }
    }
    for def in out.iter_mut() {
        def.keywords.sort();
        def.keywords.dedup();
    }
    out
}

/// 列出一个文件夹直属的图片，按文件名排序。目录不存在时给空表。
pub(crate) fn list_images(root: &Path, folder: &FolderDef) -> Vec<CoverImage> {
    let mut out: Vec<CoverImage> = Vec::new();
    let Ok(entries) = std::fs::read_dir(root.join(&folder.path)) else {
        return out;
    };
    let mut files: Vec<(String, std::path::PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            let is_file = entry
                .file_type()
                .map(|kind| kind.is_file())
                .unwrap_or(false);
            (is_file && !name.starts_with('.') && is_image_name(&name))
                .then(|| (name, entry.path()))
        })
        .collect();
    files.sort_by(|a, b| a.0.cmp(&b.0));

    for (name, full) in files {
        let bytes = std::fs::metadata(&full).map(|meta| meta.len()).unwrap_or(0);
        let dims = image::size(&full);
        if !is_cover_candidate(
            &name,
            dims.map(|(width, _)| width),
            dims.map(|(_, height)| height),
        ) {
            continue;
        }
        out.push(CoverImage {
            url: join_url(&folder.url, &name),
            path: format!("{}/{}", folder.path, name),
            name,
            bytes,
            width: dims.map(|(width, _)| width),
            height: dims.map(|(_, height)| height),
            used_by: Vec::new(),
        });
    }
    out
}
