//! 封面命令：扫描组规则读写与封面索引扫描。
//!
//! 命令层只做路径规范化与转发；扫描组校验、封面解析、打分都在
//! `talc_site::covers` 里。写回 frontmatter 走后续的补丁命令，不在这一层猜。

use talc_core::{normalize, Result};

use talc_site::{
    CoverAssignItem, CoverConfig, CoverDeleteResult, CoverImage, CoverIndex, CoverPatchResult,
    CoverRenameResult, CoverResizeResult,
};

/// 当前生效的扫描组规则；没有规则文件时返回按站点画像推导的默认分组。
#[tauri::command]
pub fn covers_config(root: String) -> Result<CoverConfig> {
    let target = normalize(&root)?;
    Ok(talc_site::cover_config(&target))
}

/// 校验并保存扫描组规则到 `.talc/covers.json`，返回规范化后的结果。
#[tauri::command]
pub fn covers_set_config(root: String, config: CoverConfig) -> Result<CoverConfig> {
    let target = normalize(&root)?;
    talc_site::save_cover_config(&target, &config)
}

/// 扫描封面索引：文章封面、封面文件夹图片、推荐文件夹与图床引用。只读。
#[tauri::command]
pub fn covers_scan(root: String) -> Result<CoverIndex> {
    let target = normalize(&root)?;
    Ok(talc_site::scan_covers(&target))
}

/// 把一张候选封面（仓库路径或图床 URL）写进某篇文章的封面字段。行级补丁 + 写前备份。
#[tauri::command]
pub fn covers_assign(
    root: String,
    article: String,
    field: String,
    value: String,
) -> Result<CoverPatchResult> {
    let target = normalize(&root)?;
    talc_site::assign_cover(&target, &article, &field, &value)
}

/// 批量写入封面字段（「分配给文章」）。逐条执行，失败项带回原因码。
#[tauri::command]
pub fn covers_assign_many(
    root: String,
    items: Vec<CoverAssignItem>,
) -> Result<Vec<CoverPatchResult>> {
    let target = normalize(&root)?;
    Ok(talc_site::assign_covers(&target, &items))
}

/// 移除某篇文章的封面字段（只清 frontmatter，不删图片文件）。
#[tauri::command]
pub fn covers_remove(root: String, article: String, field: String) -> Result<CoverPatchResult> {
    let target = normalize(&root)?;
    talc_site::remove_cover(&target, &article, &field)
}

/// 按写前备份还原文章，返回被还原的相对路径。
#[tauri::command]
pub fn covers_undo(root: String, backup: String) -> Result<String> {
    let target = normalize(&root)?;
    talc_site::undo_cover(&target, &backup)
}

/// 把一张本地图片复制进封面文件夹，重名自动加序号。
#[tauri::command]
pub fn covers_import(root: String, from: String, folder: String) -> Result<CoverImage> {
    let target = normalize(&root)?;
    talc_site::import_cover(&target, &from, &folder)
}

/// 删除封面文件。正在使用它的文章会把封面字段留空（写前备份）；清不掉时整体不动。
#[tauri::command]
pub fn covers_delete(root: String, path: String) -> Result<CoverDeleteResult> {
    let target = normalize(&root)?;
    talc_site::delete_cover(&target, &path)
}

/// 重命名封面文件，并同步更新引用它的文章 frontmatter。
#[tauri::command]
pub fn covers_rename(root: String, path: String, name: String) -> Result<CoverRenameResult> {
    let target = normalize(&root)?;
    talc_site::rename_cover(&target, &path, &name)
}

/// 把封面图调整到指定宽高（居中裁剪后缩放，原图先备份）。
#[tauri::command]
pub fn covers_resize(
    root: String,
    path: String,
    width: u32,
    height: u32,
) -> Result<CoverResizeResult> {
    let target = normalize(&root)?;
    talc_site::resize_cover(&target, &path, width, height)
}
