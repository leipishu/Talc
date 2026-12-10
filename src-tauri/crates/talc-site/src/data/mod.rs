//! 数据文件：`blog/tags.yml`、`blog/authors.yml`、`data/*.yaml`、`_data/*.yml`。
//!
//! 这类文件不是「站点配置」，而是**表**：键是条目名，值是一组字段。它们同时是
//! front-matter 的引用源（`authors: [slorber]` 指向 `authors.yml` 里的键），
//! 所以既要做成可读的表，也要能改单个字段。
//!
//! 只支持映射形式的表（`key:` 下面缩进一组字段）。列表形式（`- name: x`）
//! 能读不能写——那种结构里没有稳定的「键」，改哪一条都靠猜。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::path::Path;

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use crate::dict::ConfigKind;
use crate::patch::{apply, write_patched, PatchResult};
use crate::profile::{detect, ConfigRole, ParseMode};

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DataField {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DataEntry {
    /// 条目键：`releases`、`leipishu`。
    pub key: String,
    pub fields: Vec<DataField>,
    /// 列表形式（`- name: x`）没有稳定键，只能读。
    pub writable: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DataFile {
    pub path: String,
    pub entries: Vec<DataEntry>,
}

fn split_field(line: &str) -> Option<(String, String)> {
    let (name, value) = line.split_once(':')?;
    let name = name.trim().trim_matches('"').to_string();
    if name.is_empty() {
        return None;
    }

    let value = value.trim();
    let value = value.split(" #").next().unwrap_or(value).trim();
    let value = value
        .trim_matches('"')
        .trim_matches('\'')
        .trim_end_matches(',')
        .trim()
        .to_string();
    Some((name, value))
}

fn parse(text: &str) -> Vec<DataEntry> {
    let mut entries: Vec<DataEntry> = Vec::new();

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let indent = line.len() - line.trim_start().len();

        // 列表形式：`- name: Talc`
        if indent == 0 && trimmed.starts_with("- ") {
            entries.push(DataEntry {
                key: String::new(),
                fields: Vec::new(),
                writable: false,
            });
            if let (Some(entry), Some((name, value))) =
                (entries.last_mut(), split_field(&trimmed[2..]))
            {
                entry.fields.push(DataField { name, value });
            }
            continue;
        }

        if indent == 0 {
            let Some((name, value)) = split_field(trimmed) else {
                continue;
            };
            entries.push(DataEntry {
                key: name.clone(),
                fields: Vec::new(),
                writable: true,
            });
            if !value.is_empty() {
                if let Some(entry) = entries.last_mut() {
                    entry.fields.push(DataField {
                        name: "value".to_string(),
                        value,
                    });
                }
            }
            continue;
        }

        if let (Some(entry), Some((name, value))) = (entries.last_mut(), split_field(trimmed)) {
            if !value.is_empty() {
                entry.fields.push(DataField { name, value });
            }
        }
    }

    // 列表形式没有键，用 `name` 字段兜底，至少界面上认得出是哪一条
    for entry in &mut entries {
        if entry.key.is_empty() {
            entry.key = entry
                .fields
                .iter()
                .find(|field| field.name == "name")
                .map(|field| field.value.clone())
                .unwrap_or_else(|| "?".to_string());
        }
    }

    entries.retain(|entry| !entry.fields.is_empty());
    entries
}

/// 站点里的所有数据文件。空文件不进列表。
pub fn list_data(root: &Path) -> Vec<DataFile> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };

    profile
        .configs
        .iter()
        .filter(|item| item.role == ConfigRole::Data && item.parse == ParseMode::Strict)
        .filter_map(|item| {
            let text = std::fs::read_to_string(root.join(&item.path)).ok()?;
            let entries = parse(&text);
            (!entries.is_empty()).then(|| DataFile {
                path: item.path.clone(),
                entries,
            })
        })
        .collect()
}

/// 改一条里的一个字段。`entry` 是条目键，`field` 是字段名。
pub fn patch_entry(
    root: &Path,
    file: &str,
    entry: &str,
    field: &str,
    value: &str,
) -> Result<PatchResult> {
    let Some(profile) = detect(root) else {
        return Ok(PatchResult::refused("unknown_file"));
    };
    let Some(config) = profile.configs.iter().find(|item| item.path == file) else {
        return Ok(PatchResult::refused("unknown_file"));
    };
    if config.role != ConfigRole::Data || !config.writable || config.parse != ParseMode::Strict {
        return Ok(PatchResult::refused("read_only"));
    }

    let text = std::fs::read_to_string(root.join(file))
        .map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))?;

    // 条目 → 字段是两层，正好和 `params.author` 同形，直接复用行级补丁
    let key = format!("{entry}.{field}");
    let Some((body, index)) = apply(&text, &key, value, ConfigKind::Text) else {
        return Ok(PatchResult::refused("not_found"));
    };

    write_patched(root, file, &text, &body)?;
    Ok(PatchResult::ok(index))
}
