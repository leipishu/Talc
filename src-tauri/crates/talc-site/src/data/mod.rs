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

use crate::config::indent_of;
use crate::dict::ConfigKind;
use crate::patch::{apply, write_patched, PatchResult};
use crate::profile::{detect, ConfigFormat, ConfigRole, ParseMode};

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
    /// 列表里的第几项（1 起）。映射形式为 0，用来在没有 name 时兜底成 `#3`。
    #[serde(skip)]
    #[ts(skip)]
    pub ordinal: usize,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DataFile {
    pub path: String,
    pub entries: Vec<DataEntry>,
}

fn split_field(line: &str) -> Option<(String, String)> {
    let (name, value) = line.split_once(':').or_else(|| line.split_once('='))?;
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

/// 解析 YAML 子集：映射、列表、标量。
///
/// 关键只有一条：**任何缩进上的 `- ` 都开一条新记录**。
/// 之前只认顶格的 `-`，所以 `list://n  - name: Java` 会把 `- name` 当成字段名，
/// 整份数据塌成一条记录（键还是 `?`）。
fn parse_yaml(text: &str) -> Vec<DataEntry> {
    let mut entries: Vec<DataEntry> = Vec::new();
    let mut ordinal = 0usize;

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let indent = indent_of(line);

        if let Some(item) = trimmed.strip_prefix("- ") {
            ordinal += 1;
            entries.push(DataEntry {
                key: String::new(),
                fields: Vec::new(),
                writable: false,
                ordinal,
            });
            if let (Some(entry), Some((name, value))) = (entries.last_mut(), split_field(item)) {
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
                ordinal: 0,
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

    entries
}

/// JSON 数据文件走真正的解析器：结构就是结构，不该靠缩进猜。
fn parse_json(text: &str) -> Vec<DataEntry> {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(text) else {
        return Vec::new();
    };
    entries_of(&value)
}

fn entries_of(value: &serde_json::Value) -> Vec<DataEntry> {
    match value {
        serde_json::Value::Object(map) => map
            .iter()
            .map(|(key, item)| {
                let mut fields = fields_of(item);
                // 值是数组/对象时只有一条摘要字段，名字用键本身更有意义
                if let Some(only) = fields.first_mut() {
                    if only.name == "value" {
                        only.name = key.clone();
                    }
                }
                DataEntry {
                    key: key.clone(),
                    fields,
                    writable: false,
                    ordinal: 0,
                }
            })
            .collect(),
        serde_json::Value::Array(items) => items
            .iter()
            .enumerate()
            .map(|(index, item)| {
                let fields = fields_of(item);
                let key = fields
                    .iter()
                    .find(|field| matches!(field.name.as_str(), "name" | "title" | "id"))
                    .map(|field| field.value.clone())
                    .unwrap_or_else(|| format!("#{}", index + 1));
                DataEntry {
                    key,
                    fields,
                    writable: false,
                    ordinal: index + 1,
                }
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// 一个值压成一行字：数组取各项的名字，对象给键名。
fn scalar_of(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::String(text) => Some(text.clone()),
        serde_json::Value::Number(number) => Some(number.to_string()),
        serde_json::Value::Bool(flag) => Some(flag.to_string()),
        serde_json::Value::Null => None,
        serde_json::Value::Array(items) => {
            let names: Vec<String> = items.iter().filter_map(label_of).collect();
            if names.is_empty() {
                return Some("[]".to_string());
            }
            Some(names.join("、"))
        }
        serde_json::Value::Object(map) => {
            if map.is_empty() {
                return Some("{}".to_string());
            }
            let keys: Vec<String> = map.keys().take(6).cloned().collect();
            Some(keys.join("、"))
        }
    }
}

/// 数组里一项的“名字”：`name` / `title` / `id`，否则就是标量本身。
fn label_of(value: &serde_json::Value) -> Option<String> {
    if let serde_json::Value::Object(map) = value {
        for key in ["name", "title", "id"] {
            if let Some(item) = map.get(key).and_then(scalar_of) {
                return Some(item);
            }
        }
        return None;
    }
    scalar_of(value)
}

fn fields_of(value: &serde_json::Value) -> Vec<DataField> {
    match value {
        serde_json::Value::Object(map) => map
            .iter()
            .filter_map(|(name, item)| {
                scalar_of(item).map(|value| DataField {
                    name: name.clone(),
                    value,
                })
            })
            .collect(),
        other => scalar_of(other)
            .map(|value| {
                vec![DataField {
                    name: "value".to_string(),
                    value,
                }]
            })
            .unwrap_or_default(),
    }
}

fn parse(text: &str) -> Vec<DataEntry> {
    let mut entries = if text.trim_start().starts_with(['{', '[']) {
        parse_json(text)
    } else {
        parse_yaml(text)
    };

    // 列表项没有键，用 `name` 兜底；再没有就给序号，至少界面上认得出是哪一条
    for entry in &mut entries {
        if entry.key.is_empty() {
            entry.key = entry
                .fields
                .iter()
                .find(|field| field.name == "name")
                .map(|field| field.value.clone())
                .unwrap_or_else(|| format!("#{}", entry.ordinal));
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

    // 条目 → 字段是两层，正好和 `params.author` 同形，直接复用行级补丁。
    // 顶层标量（`class_name: x`）没有子字段，键就是条目本身。
    let key = if field == "value" {
        entry.to_string()
    } else {
        format!("{entry}.{field}")
    };
    let json = config.format == ConfigFormat::Json;
    let Some((body, index)) = apply(&text, &key, value, ConfigKind::Text, json) else {
        return Ok(PatchResult::refused("not_found"));
    };

    write_patched(root, file, &text, &body)?;
    Ok(PatchResult::ok(index))
}
