//! 博客封面：扫描组规则、封面解析、内容打分与封面库索引。
//!
//! 引擎只读：给定仓库根，返回一份 `CoverIndex`——每个扫描组下有哪些文章、
//! 每篇文章的显式封面（frontmatter）与随文约定封面、推荐去哪个仓库封面文件夹、
//! 以及每个封面文件夹里的图片被哪些文章使用。规则存 `.talc/covers.json`，
//! 缺失时按站点画像推导默认扫描组；写回 frontmatter 是另一条路径（带补丁与备份）。

mod collect;
mod config;
mod folders;
mod front;
mod image;
mod import;
mod manage;
mod resize;
mod resolve;
mod scan;
mod score;
mod write;

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;
#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests_manage;
#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests_more;
#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests_write;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::articles::ArticleKind;

pub use config::{load_config as cover_config, save_config as save_cover_config, ScanGroup};
pub use import::import_cover;
pub use manage::{delete_cover, rename_cover, CoverDeleteResult, CoverRenameResult};
pub use resize::{resize_cover, CoverResizeResult};
pub use scan::scan_covers;
pub use write::{
    assign_cover, assign_covers, remove_cover, undo_cover, CoverAssignItem, CoverPatchResult,
};

/// 图床策略：允许 / 提示 / 禁止。只影响检查与提示，不改变解析结果。
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum RemotePolicy {
    #[default]
    Allow,
    Warn,
    Forbid,
}

/// 封面来源：仓库里的图片文件，或图床 URL。
#[derive(Debug, Clone, Copy, Serialize, TS, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum CoverKind {
    Repo,
    Remote,
}

/// 一篇文章的封面当前处于什么状态。
#[derive(Debug, Clone, Copy, Serialize, TS, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum CoverStatus {
    None,
    Repo,
    RepoMissing,
    Remote,
}

/// 解析后的封面引用。`resolved` 对仓库封面是相对仓库根的路径，对图床是 URL。
#[derive(Debug, Clone, Serialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverRef {
    pub kind: CoverKind,
    /// frontmatter 里的原值；随文约定封面是仓库相对路径。
    pub raw: String,
    /// 命中的 frontmatter 字段；随文约定封面为 `None`。
    pub field: Option<String>,
    pub resolved: String,
    /// 仓库封面映射出的站点 URL；图床封面即原 URL。
    pub url: Option<String>,
    /// 仓库文件是否存在；图床封面恒为 `false`。
    pub exists: bool,
    /// 图床封面是否探测可达；仓库封面与 `exists` 一致。
    pub verified: bool,
    #[ts(type = "number | null")]
    pub bytes: Option<u64>,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

/// 打分理由的结构化描述。`kind` 为 `tag` / `keyword` / `section` / `usage` / `pin`，
/// 文案由前端按 `covers.reason.<kind>` 翻译，Rust 不产出面向用户的句子。
#[derive(Debug, Clone, Serialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ScoreReason {
    pub kind: String,
    pub terms: Vec<String>,
    pub points: u32,
}

/// 一个封面文件夹对某篇文章的推荐分与理由。
#[derive(Debug, Clone, Serialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct FolderScore {
    pub folder: String,
    pub score: u32,
    pub reasons: Vec<ScoreReason>,
}

/// 推荐文件夹里排在前面的候选封面。
#[derive(Debug, Clone, Serialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverCandidate {
    pub path: String,
    pub url: String,
    pub score: u32,
    pub used_by: u32,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

/// 一篇文章的封面全貌。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ArticleCover {
    pub path: String,
    pub group: String,
    /// 文章分类：`post` / `page` / `meta`。工作台默认只展示文章，页面按框架策略过滤。
    pub kind: ArticleKind,
    pub title: String,
    pub date: String,
    pub draft: bool,
    pub tags: Vec<String>,
    pub categories: Vec<String>,
    /// 分组目录下的第一级目录；直接放在分组根下时为空串。
    pub section: String,
    pub explicit: Option<CoverRef>,
    pub convention: Option<CoverRef>,
    pub effective: Option<CoverRef>,
    pub status: CoverStatus,
    pub pinned_folder: Option<String>,
    pub recommended_folder: Option<String>,
    pub folder_scores: Vec<FolderScore>,
    pub candidates: Vec<CoverCandidate>,
}

/// 封面文件夹里的一张图片。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverImage {
    pub name: String,
    /// 相对仓库根，`/` 分隔。
    pub path: String,
    /// 站点 URL（封面字段里应写入的值）。
    pub url: String,
    #[ts(type = "number")]
    pub bytes: u64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// 正在使用这张图片的文章路径。
    pub used_by: Vec<String>,
}

/// 一个封面文件夹：仓库静态目录下按约定或配置登记的封面池。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverFolderInfo {
    pub path: String,
    pub url: String,
    pub exists: bool,
    pub keywords: Vec<String>,
    pub images: Vec<CoverImage>,
}

/// 文章里引用过的图床封面。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RemoteCover {
    pub url: String,
    pub host: String,
    pub used_by: Vec<String>,
}

/// 扫描组的解析结果：补全框架与封面字段后的视图。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GroupInfo {
    pub id: String,
    pub name: String,
    pub dirs: Vec<String>,
    pub framework: String,
    pub cover_fields: Vec<String>,
    pub default_folder: Option<String>,
    pub remote_policy: RemotePolicy,
    /// 生效的页面策略：该组的页面是否纳入封面管理。
    pub include_pages: bool,
}

/// 封面标准尺寸：用户为这个博客设定的通用宽高。
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverSize {
    pub width: u32,
    pub height: u32,
}

/// 封面扫描的完整结果：工作台的所有只读视图都从这一份索引来。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverIndex {
    pub groups: Vec<GroupInfo>,
    pub folders: Vec<CoverFolderInfo>,
    pub articles: Vec<ArticleCover>,
    pub remotes: Vec<RemoteCover>,
    /// 本站的标准封面大小；未设置时为 `None`。
    pub standard_size: Option<CoverSize>,
}

/// 扫描组与文章级固定规则。存 `.talc/covers.json`。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverConfig {
    pub version: u32,
    pub groups: Vec<ScanGroup>,
    /// 文章路径 → 封面文件夹路径。固定优先于打分。
    #[serde(default)]
    pub pins: BTreeMap<String, String>,
    /// 本站的标准封面大小（宽 × 高）；未设置时为 `None`。
    #[serde(default)]
    pub standard_size: Option<CoverSize>,
}
