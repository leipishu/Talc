//! 扫描组规则：`dirs` 圈定博客匹配目录，其余字段决定封面字段、封面文件夹与图床策略。
//!
//! 规则存 `<root>/.talc/covers.json`。文件不存在时按站点画像推导默认分组——
//! 识别出的 `kind = Blog` 内容根就是天然的扫描组，用户不必先配置才能看到封面。

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use serde::{Deserialize, Serialize};
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use super::{CoverConfig, CoverSize, RemotePolicy};
use crate::profile::{detect, RootKind};

/// 规则文件的相对路径。
pub const CONFIG_FILE: &str = ".talc/covers.json";
pub const CONFIG_VERSION: u32 = 1;

/// 一个扫描组：一组内容目录 + 一套封面规则。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ScanGroup {
    pub id: String,
    pub name: String,
    /// 相对仓库根的目录，`/` 分隔；`.` 表示仓库根。
    pub dirs: Vec<String>,
    /// 排除的目录或文件名；命中路径前缀或文件名本身即排除。
    #[serde(default)]
    pub exclude: Vec<String>,
    /// 留空 = 跟随站点画像识别出的框架。
    #[serde(default)]
    pub framework: Option<String>,
    /// 留空 = 框架内置的封面字段表。
    #[serde(default)]
    pub cover_fields: Vec<String>,
    /// 额外的封面文件夹（相对仓库根），叠加在静态目录推导结果之上。
    #[serde(default)]
    pub cover_folders: Vec<String>,
    /// 没有任何打分信号时退回的文件夹。
    #[serde(default)]
    pub default_folder: Option<String>,
    /// 文件夹路径 → 额外关键词。目录名本身会自动成为关键词。
    #[serde(default)]
    pub folder_keywords: BTreeMap<String, Vec<String>>,
    #[serde(default)]
    pub remote_policy: RemotePolicy,
    /// 是否把被标记为「页面」的文章也纳入封面管理。`None` = 跟随框架默认：
    /// Hugo / Hexo / Docusaurus 的页面支持封面字段，VitePress / VuePress / Astro
    /// 与自定义站点默认不纳入（自定义站点可在工作台开关）。
    #[serde(default)]
    pub include_pages: Option<bool>,
}

/// 没有规则文件时的默认扫描组：站点画像里 `kind = Blog` 的内容根。
/// 没有 Blog 根就退到 Mixed，再退到全部根；识别不出站点时收仓库根。
pub fn default_groups(root: &Path) -> Vec<ScanGroup> {
    let profile = detect(root);
    let mut dirs: Vec<String> = Vec::new();

    if let Some(profile) = &profile {
        let pick = |kind: RootKind| -> Vec<String> {
            profile
                .roots
                .iter()
                .filter(|item| item.kind == kind)
                .map(|item| item.path.clone())
                .collect()
        };
        dirs = pick(RootKind::Blog);
        if dirs.is_empty() {
            dirs = pick(RootKind::Mixed);
        }
        if dirs.is_empty() {
            dirs = profile.roots.iter().map(|item| item.path.clone()).collect();
        }
    }
    if dirs.is_empty() {
        dirs.push(".".to_string());
    }

    dirs.into_iter()
        .enumerate()
        .map(|(index, dir)| {
            let id = if dir == "." {
                "default".to_string()
            } else {
                let slug: String = dir
                    .chars()
                    .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '-' })
                    .collect();
                let slug = slug.trim_matches('-').to_string();
                if slug.is_empty() {
                    format!("group-{}", index + 1)
                } else {
                    slug
                }
            };
            ScanGroup {
                id,
                name: dir.clone(),
                dirs: vec![dir],
                exclude: Vec::new(),
                framework: None,
                cover_fields: Vec::new(),
                cover_folders: Vec::new(),
                default_folder: None,
                folder_keywords: BTreeMap::new(),
                remote_policy: RemotePolicy::Allow,
                include_pages: None,
            }
        })
        .collect()
}

/// 读规则。文件缺失或解析失败时退回默认分组，不阻塞打开工作台。
pub fn load_config(root: &Path) -> CoverConfig {
    let path = root.join(CONFIG_FILE);
    if let Ok(text) = std::fs::read_to_string(&path) {
        if let Ok(mut config) = serde_json::from_str::<CoverConfig>(&text) {
            config.version = CONFIG_VERSION;
            if !config.groups.is_empty() {
                return config;
            }
        }
    }
    CoverConfig {
        version: CONFIG_VERSION,
        groups: default_groups(root),
        pins: BTreeMap::new(),
        standard_size: None,
    }
}

/// 校验并保存规则。组 id 缺失时补一个，重复的加序号；非法路径直接拒绝。
pub fn save_config(root: &Path, config: &CoverConfig) -> Result<CoverConfig> {
    let normalized = normalize(config)?;
    let mut text = serde_json::to_string_pretty(&normalized)
        .map_err(|err| AppError::new(codes::COVER_CONFIG_INVALID, err.to_string()))?;
    text.push('\n');
    let path = root.join(CONFIG_FILE);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    }
    std::fs::write(&path, text).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(normalized)
}

fn invalid(detail: impl Into<String>) -> AppError {
    AppError::new(codes::COVER_CONFIG_INVALID, detail)
}

/// 规范化相对仓库根的路径：`/` 分隔，去掉 `.` 段；绝对路径、`..`、盘符一律拒绝。
/// 结果为空（例如输入 `./`）时返回 `None`。
pub(crate) fn normalize_relative(input: &str) -> Option<String> {
    let cleaned = input.trim().replace('\\', "/");
    if cleaned.is_empty() || cleaned.starts_with('/') || cleaned.contains(':') {
        return None;
    }
    let mut parts: Vec<&str> = Vec::new();
    for part in cleaned.split('/') {
        match part {
            "" | "." => {}
            ".." => return None,
            other => parts.push(other),
        }
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

/// 以 `base` 为基准拼接相对路径，折叠 `.` 与 `..`；越出仓库根返回 `None`。
pub(crate) fn join_relative(base: &str, rel: &str) -> Option<String> {
    let cleaned = rel.trim().replace('\\', "/");
    if cleaned.starts_with('/') || cleaned.contains(':') {
        return None;
    }
    let mut parts: Vec<String> = Vec::new();
    if base != "." {
        parts.extend(
            base.split('/')
                .filter(|part| !part.is_empty())
                .map(str::to_string),
        );
    }
    for part in cleaned.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            other => parts.push(other.to_string()),
        }
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

fn normalize_dirs(dirs: &[String], field: &str) -> Result<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for raw in dirs {
        let trimmed = raw.trim().replace('\\', "/");
        let path = if trimmed == "." || trimmed == "./" {
            ".".to_string()
        } else {
            let Some(path) = normalize_relative(raw) else {
                return Err(invalid(format!("{field}: {raw}")));
            };
            path
        };
        if !out.contains(&path) {
            out.push(path);
        }
    }
    if out.is_empty() {
        return Err(invalid(format!("{field} is empty")));
    }
    Ok(out)
}

fn normalize_optional(raw: &Option<String>, field: &str) -> Result<Option<String>> {
    match raw
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        None => Ok(None),
        Some(value) => normalize_relative(value)
            .map(Some)
            .ok_or_else(|| invalid(format!("{field}: {value}"))),
    }
}

fn normalize_groups(groups: &[ScanGroup]) -> Result<Vec<ScanGroup>> {
    if groups.is_empty() {
        return Err(invalid("groups is empty"));
    }
    let mut used: BTreeSet<String> = BTreeSet::new();
    let mut out: Vec<ScanGroup> = Vec::new();

    for (index, group) in groups.iter().enumerate() {
        let mut id = group.id.trim().to_string();
        if id.is_empty() {
            id = format!("group-{}", index + 1);
        }
        let base = id.clone();
        let mut suffix = 2;
        while !used.insert(id.clone()) {
            id = format!("{base}-{suffix}");
            suffix += 1;
        }

        let name = {
            let trimmed = group.name.trim();
            if trimmed.is_empty() {
                id.clone()
            } else {
                trimmed.to_string()
            }
        };

        let dirs = normalize_dirs(&group.dirs, "dirs")?;
        let exclude = group
            .exclude
            .iter()
            .filter_map(|item| normalize_relative(item))
            .collect();
        let framework = group
            .framework
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);
        let cover_fields: Vec<String> = group
            .cover_fields
            .iter()
            .map(|item| item.trim().to_string())
            .filter(|item| !item.is_empty())
            .collect();
        let mut cover_folders: Vec<String> = Vec::new();
        for raw in &group.cover_folders {
            let Some(path) = normalize_relative(raw) else {
                return Err(invalid(format!("cover_folders: {raw}")));
            };
            if !cover_folders.contains(&path) {
                cover_folders.push(path);
            }
        }
        let default_folder = normalize_optional(&group.default_folder, "default_folder")?;

        let mut folder_keywords: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for (folder, words) in &group.folder_keywords {
            let Some(path) = normalize_relative(folder) else {
                return Err(invalid(format!("folder_keywords: {folder}")));
            };
            let mut cleaned: Vec<String> = Vec::new();
            for word in words {
                let word = word.trim().to_lowercase();
                if !word.is_empty() && !cleaned.contains(&word) {
                    cleaned.push(word);
                }
            }
            if !cleaned.is_empty() {
                folder_keywords.entry(path).or_default().extend(cleaned);
            }
        }

        out.push(ScanGroup {
            id,
            name,
            dirs,
            exclude,
            framework,
            cover_fields,
            cover_folders,
            default_folder,
            folder_keywords,
            remote_policy: group.remote_policy,
            include_pages: group.include_pages,
        });
    }
    Ok(out)
}

fn normalize_pins(pins: &BTreeMap<String, String>) -> Result<BTreeMap<String, String>> {
    let mut out: BTreeMap<String, String> = BTreeMap::new();
    for (article, folder) in pins {
        let Some(article) = normalize_relative(article) else {
            return Err(invalid(format!("pins: {article}")));
        };
        let Some(folder) = normalize_relative(folder) else {
            return Err(invalid(format!("pins: {folder}")));
        };
        out.insert(article, folder);
    }
    Ok(out)
}

fn normalize_size(size: Option<CoverSize>) -> Result<Option<CoverSize>> {
    match size {
        None => Ok(None),
        Some(size) if (16..=8192).contains(&size.width) && (16..=8192).contains(&size.height) => {
            Ok(Some(size))
        }
        Some(_) => Err(invalid("standard_size out of range")),
    }
}

fn normalize(config: &CoverConfig) -> Result<CoverConfig> {
    Ok(CoverConfig {
        version: CONFIG_VERSION,
        groups: normalize_groups(&config.groups)?,
        pins: normalize_pins(&config.pins)?,
        standard_size: normalize_size(config.standard_size)?,
    })
}
