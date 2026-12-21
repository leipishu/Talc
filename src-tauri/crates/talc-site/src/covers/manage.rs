//! 封面文件管理：删除、重命名。两者都会联动正在使用该封面的文章：
//! 删除把封面字段留空，重命名把字段值里的文件名替换成新名字；写前各自备份。

use std::path::Path;

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use super::config::{load_config, normalize_relative};
use super::folders::{derive_folders, FolderDef};
use super::resolve::{is_image_name, join_url};
use super::write::{assign_cover, backup_file, clear_cover, undo_cover, CoverPatchResult};
use super::{scan_covers, CoverIndex, CoverKind};
use crate::assets::asset_dirs;

/// 删除封面的结果。`blocked` 非空时 `deleted = false`，文件与文章都不会被改动。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverDeleteResult {
    pub path: String,
    pub deleted: bool,
    pub cleared: Vec<CoverPatchResult>,
    pub blocked: Vec<CoverPatchResult>,
}

/// 重命名封面的结果。`blocked` 非空时 `renamed = false`。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverRenameResult {
    pub path: String,
    pub new_path: String,
    pub new_url: String,
    pub renamed: bool,
    pub updated: Vec<CoverPatchResult>,
    pub blocked: Vec<CoverPatchResult>,
}

/// 校验路径是某个封面文件夹里的直属图片，返回（规范路径, 所在文件夹）。
pub(crate) fn cover_folder(root: &Path, path: &str) -> Result<(String, FolderDef)> {
    let path = normalize_relative(path)
        .ok_or_else(|| AppError::new(codes::COVER_CONFIG_INVALID, "bad cover path"))?;
    let config = load_config(root);
    let assets = asset_dirs(root);
    let folders = derive_folders(root, &assets, &config.groups);
    let parent = path.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("");
    let folder = folders
        .into_iter()
        .find(|item| item.path == parent)
        .ok_or_else(|| AppError::new(codes::COVER_CONFIG_INVALID, "not a cover folder"))?;
    Ok((path, folder))
}

struct Usage {
    article: String,
    field: String,
    raw: String,
}

/// 找出显式引用这张图的文章。字段是嵌套 / 点分路径的归入 `blocked`（写回不支持）。
fn references(index: &CoverIndex, path: &str) -> (Vec<Usage>, Vec<CoverPatchResult>) {
    let mut used: Vec<Usage> = Vec::new();
    let mut blocked: Vec<CoverPatchResult> = Vec::new();
    for article in &index.articles {
        let Some(cover) = &article.explicit else {
            continue;
        };
        if cover.kind != CoverKind::Repo || cover.resolved != path {
            continue;
        }
        match &cover.field {
            Some(field) if !field.is_empty() && !field.contains('.') => used.push(Usage {
                article: article.path.clone(),
                field: field.clone(),
                raw: cover.raw.clone(),
            }),
            _ => blocked.push(CoverPatchResult::refused(&article.path, "nested")),
        }
    }
    (used, blocked)
}

fn rollback(root: &Path, applied: &[CoverPatchResult]) {
    for done in applied {
        if let Some(backup) = &done.backup {
            let _ = undo_cover(root, backup);
        }
    }
}

/// 删除封面文件。若有文章正在使用，先把这些文章的封面字段留空（写前备份）；
/// 任何一篇清不掉就回滚全部改动并保持文件不动。
pub fn delete_cover(root: &Path, path: &str) -> Result<CoverDeleteResult> {
    let (path, _folder) = cover_folder(root, path)?;
    if !root.join(&path).is_file() {
        return Err(AppError::new(codes::FILE_NOT_FOUND, path));
    }
    let index = scan_covers(root);
    let (used, mut blocked) = references(&index, &path);
    if !blocked.is_empty() {
        return Ok(CoverDeleteResult {
            path,
            deleted: false,
            cleared: Vec::new(),
            blocked,
        });
    }
    let mut cleared: Vec<CoverPatchResult> = Vec::new();
    for usage in &used {
        let result = clear_cover(root, &usage.article, &usage.field)?;
        if result.applied {
            cleared.push(result);
        } else {
            blocked.push(result);
        }
    }
    if !blocked.is_empty() {
        rollback(root, &cleared);
        return Ok(CoverDeleteResult {
            path,
            deleted: false,
            cleared: Vec::new(),
            blocked,
        });
    }
    backup_file(root, &path)?;
    std::fs::remove_file(root.join(&path))
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(CoverDeleteResult {
        path,
        deleted: true,
        cleared,
        blocked: Vec::new(),
    })
}

fn validate_name(raw: &str, original_name: &str) -> Result<String> {
    let trimmed = raw.trim();
    let illegal = trimmed.is_empty()
        || trimmed.starts_with('.')
        || trimmed.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
        || trimmed.contains("..");
    if illegal {
        return Err(AppError::new(codes::COVER_NAME_INVALID, trimmed));
    }
    let name = if trimmed.contains('.') {
        trimmed.to_string()
    } else {
        let ext = original_name
            .rsplit_once('.')
            .map(|(_, ext)| ext.to_string())
            .unwrap_or_default();
        if ext.is_empty() {
            trimmed.to_string()
        } else {
            format!("{trimmed}.{ext}")
        }
    };
    if !is_image_name(&name) {
        return Err(AppError::new(codes::COVER_NAME_INVALID, name));
    }
    Ok(name)
}

/// 把 frontmatter 值里的文件名换成新名字，保留目录前缀、引号风格与查询串。
fn renamed_raw(raw: &str, new_name: &str) -> String {
    let (main, suffix) = match raw.find(['?', '#']) {
        Some(at) => (&raw[..at], &raw[at..]),
        None => (raw, ""),
    };
    let prefix = main
        .rsplit_once('/')
        .map(|(dir, _)| format!("{dir}/"))
        .unwrap_or_default();
    format!("{prefix}{new_name}{suffix}")
}

/// 重命名封面文件，并同步更新所有引用它的文章 frontmatter。改名失败或字段写不进时整体回滚。
pub fn rename_cover(root: &Path, path: &str, new_name: &str) -> Result<CoverRenameResult> {
    let (path, folder) = cover_folder(root, path)?;
    let old_full = root.join(&path);
    if !old_full.is_file() {
        return Err(AppError::new(codes::FILE_NOT_FOUND, path));
    }
    let old_name = path.rsplit('/').next().unwrap_or(&path).to_string();
    let name = validate_name(new_name, &old_name)?;
    let new_path = format!("{}/{}", folder.path, name);
    let new_url = join_url(&folder.url, &name);
    if new_path == path {
        return Err(AppError::new(codes::COVER_NAME_INVALID, "same name"));
    }
    let new_full = root.join(&new_path);
    if new_full.exists() {
        return Err(AppError::new(codes::COVER_NAME_EXISTS, new_path));
    }
    let index = scan_covers(root);
    let (used, blocked) = references(&index, &path);
    if !blocked.is_empty() {
        return Ok(CoverRenameResult {
            path,
            new_path,
            new_url,
            renamed: false,
            updated: Vec::new(),
            blocked,
        });
    }
    std::fs::rename(&old_full, &new_full)
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;

    let mut updated: Vec<CoverPatchResult> = Vec::new();
    let mut failed: Vec<CoverPatchResult> = Vec::new();
    for usage in &used {
        let raw = renamed_raw(&usage.raw, &name);
        let result = assign_cover(root, &usage.article, &usage.field, &raw)?;
        if result.applied {
            updated.push(result);
        } else {
            failed.push(result);
        }
    }
    if !failed.is_empty() {
        rollback(root, &updated);
        let _ = std::fs::rename(&new_full, &old_full);
        return Ok(CoverRenameResult {
            path,
            new_path,
            new_url,
            renamed: false,
            updated: Vec::new(),
            blocked: failed,
        });
    }
    Ok(CoverRenameResult {
        path,
        new_path,
        new_url,
        renamed: true,
        updated,
        blocked: Vec::new(),
    })
}
