//! 封面命令：扫描组规则读写与封面索引扫描。
//!
//! 命令层只做路径规范化与转发；扫描组校验、封面解析、打分都在
//! `talc_site::covers` 里。写回 frontmatter 走后续的补丁命令，不在这一层猜。

use talc_core::{normalize, Result};

use talc_site::{CoverConfig, CoverIndex};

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
