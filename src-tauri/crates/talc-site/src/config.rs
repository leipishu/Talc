//! 读站点配置：把字典里的键映射到仓库里真实存在的值。
//!
//! 只读，不写。值读取是「逐行找键」，不是完整解析：顶层键、以及任意深度的嵌套
//! （`params.author`、`markup.goldmark.renderer.unsafe`）都能读出来，但读到的只是
//! 「这一行写了什么」。块结构只给子键摘要，不猜值——见 `value` 模块的说明。
//!
//! 对 TS/JS 配置同样有效，只是不能走表单写回（`ParseMode::Heuristic`）：
//! 界面据此把用户送去代码编辑器。

mod json;
mod value;

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

pub(crate) use value::{
    file_keys, indent_of, is_block_header, read_at, top_keys, value_at, Found, Value,
};

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

use crate::dict::{self, ConfigFieldView, ConfigKind, Risk};
use crate::profile::{detect, ConfigFile, ConfigFormat, ConfigRole, ParseMode, SiteProfile};

/// 一个键在文件里的形状。界面按它决定显示成一行值、一排标签，还是「N 项设置」。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ConfigShape {
    /// 标量。
    Scalar,
    /// 列表，已经美化成 `a、b`。
    List,
    /// 一块结构：`children` 是它的子键。以前这里直接吐 `{ a, b }`，
    /// 用户看到的就是一串花括号。
    Map,
    /// 文件里没有这个键。
    Absent,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ConfigEntry {
    pub field: ConfigFieldView,
    /// 没找到就是 `None`，界面显示「未设置」而不是空字符串。
    pub value: Option<String>,
    /// 块结构的子键，只有 `shape == Map` 时非空。
    pub children: Vec<String>,
    pub shape: ConfigShape,
    /// 值来自哪个文件。多文件覆盖时（`hugo.toml` + `config/_default/params.yaml`）
    /// 这是真正生效的那一个。
    pub file: Option<String>,
    /// 能不能用**表单**改写（行级补丁）。代码编辑器不受这个限制。
    pub writable: bool,
    /// 字典里有没有这个键。没有的按原键名显示，并标「未收录」。
    pub known: bool,
}

/// 表单能不能改这一份文件里的键。
///
/// 与「文件可写」分开：数据表、翻译表、侧栏与 schema 都能用代码编辑器改，
/// 但行级补丁不认识它们的结构——`export default { ... }` 里猜值的边界，
/// 猜错就是一次静默的写坏。
///
/// TS/JS 配置（`Heuristic`）**可以**走表单：它们的键值仍然写成 `key: value`，
/// 与 YAML 同一套行级补丁。真正拦的是 `ReadOnly`（主题入口、侧栏这类代码）。
fn form_writable(config: &ConfigFile) -> bool {
    if !config.writable || config.parse == ParseMode::ReadOnly {
        return false;
    }
    // 数据表是「条目 → 字段」，翻译表是「语言 → 键」，侧栏与 schema 是代码。
    !matches!(
        config.role,
        ConfigRole::Data | ConfigRole::I18n | ConfigRole::Sidebar | ConfigRole::Schema
    )
}

/// 拆分文件自带命名空间：`config/_default/params.yaml` 的顶层键等同于 `params.*`，
/// 环境目录（`config/production/params.yaml`）同理。
fn file_prefix(path: &str) -> Option<&str> {
    let mut parts = path.split('/');
    if parts.next()? != "config" {
        return None;
    }
    parts.next()?; // _default / production / ...
    parts.next()?.split('.').next()
}

/// 这个键在某一份文件里该叫什么：拆分文件要摘掉命名空间前缀。
fn key_in_file<'a>(path: &str, key: &'a str) -> &'a str {
    match file_prefix(path) {
        Some(prefix) => key
            .strip_prefix(prefix)
            .and_then(|rest| rest.strip_prefix('.'))
            .unwrap_or(key),
        None => key,
    }
}

fn split(found: Value) -> (Option<String>, Vec<String>, ConfigShape) {
    match found {
        Value::Scalar(text) => (Some(text), Vec::new(), ConfigShape::Scalar),
        Value::List(text) => (Some(text), Vec::new(), ConfigShape::List),
        Value::Map(keys) => (None, keys, ConfigShape::Map),
    }
}

fn blank_field(name: &str) -> ConfigFieldView {
    ConfigFieldView {
        key: name.to_string(),
        label: String::new(),
        summary: String::new(),
        kind: ConfigKind::Text,
        example: None,
        options: Vec::new(),
        risk: Risk::Safe,
        doc: None,
    }
}

/// 一个字典键落到某一份文件上。
fn entry_for(field: &dict::ConfigField, files: &[(&ConfigFile, String)]) -> ConfigEntry {
    let hit = files.iter().find_map(|(config, text)| {
        let key = key_in_file(&config.path, field.key);
        let found = if config.format == ConfigFormat::Json {
            json::read(text, key)
        } else {
            read_at(text, key)
        }
        .or_else(|| {
            // 文件本身就是这个块：`config/_default/menus.yaml` 的顶层键就是 menus.*
            if file_prefix(&config.path) == Some(field.key) {
                let keys = file_keys(text);
                (!keys.is_empty()).then_some(Found::block(keys))
            } else {
                None
            }
        })?;
        // 行级补丁只认「键独占一行」：单行 JSON 能读，但不给输入框
        let inline =
            found.inline && (config.format != ConfigFormat::Json || json::patchable(text, key));
        Some((found, *config, inline))
    });

    let Some((found, config, inline)) = hit else {
        return ConfigEntry {
            field: dict::view(field),
            value: None,
            children: Vec::new(),
            shape: ConfigShape::Absent,
            file: None,
            writable: false,
            known: true,
        };
    };

    // 表单只改得了"写在一行里的值"：块、块列表、对象数组都交给代码编辑器
    let (value, children, shape) = split(found.value);
    ConfigEntry {
        field: dict::view(field),
        value,
        children,
        shape,
        file: Some(config.path.clone()),
        writable: form_writable(config) && inline,
        known: true,
    }
}

/// 一个站点的全部配置项：字典顺序，值来自真实文件。
pub fn site_config(root: &Path) -> Vec<ConfigEntry> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };

    // 只读一次：一份配置要匹配几十个键，重复读盘没有意义。
    let files: Vec<(&ConfigFile, String)> = profile
        .configs
        .iter()
        .filter(|item| matches!(item.role, ConfigRole::Site | ConfigRole::Theme))
        .filter_map(|item| {
            let text = std::fs::read_to_string(root.join(&item.path)).ok()?;
            Some((item, text))
        })
        .collect();

    dict::fields_for(profile.id)
        .iter()
        .map(|field| entry_for(field, &files))
        .chain(unlisted(&profile, &files))
        .collect()
}

/// 文件里有、字典里没有的顶层键。只对 YAML / TOML / JSON 做：
/// TS 配置的顶层是 `export default {`，逐行猜没有意义。
///
/// 这些键不猜语义：按原键名出卡片，也不显示解释。自定义站点靠这一条出卡片，
/// 不需要为每个键写字典。
fn unlisted(profile: &SiteProfile, files: &[(&ConfigFile, String)]) -> Vec<ConfigEntry> {
    let known: Vec<&str> = dict::fields_for(profile.id)
        .iter()
        .map(|field| field.key)
        .collect();

    let mut out = Vec::new();
    for (config, text) in files {
        if !matches!(
            config.format,
            ConfigFormat::Yaml | ConfigFormat::Toml | ConfigFormat::Json
        ) {
            continue;
        }
        // 拆分文件属于字典里的某个块（`menus.yaml` → `menus`）：块内子键由用户定义，
        // 一个个列出来只是噪音。
        if let Some(prefix) = file_prefix(&config.path) {
            if known.contains(&prefix) {
                continue;
            }
        }

        // JSON 走解析：顶层键与值都不受缩进、单行写法影响。
        let json = config.format == ConfigFormat::Json;
        // 自定义站点没有字典，把嵌套叶子展开成卡片（`profile.name`、`copy.nav.home`）；
        // 框架的 JSON 仍只列顶层未知键，免得与字典已有的键重复。
        let names = if json && profile.id == "custom" {
            json::paths(text)
        } else if json {
            json::top_keys(text)
        } else {
            top_keys(text)
        };

        for name in names {
            if known.contains(&name.as_str()) {
                continue;
            }
            // `pagination` 是 `pagination.pagerSize` 的父块，字典已经覆盖
            if known
                .iter()
                .any(|item| item.starts_with(&format!("{name}.")))
            {
                continue;
            }
            if out.iter().any(|item: &ConfigEntry| item.field.key == name) {
                continue;
            }

            let found = if json {
                json::read(text, &name)
            } else {
                read_at(text, &name)
            };
            // 行级补丁只认「键独占一行」：单行 JSON 能读，但不给输入框
            let inline = match &found {
                Some(item) => item.inline && (!json || json::patchable(text, &name)),
                None => false,
            };
            let (value, children, shape) = match found {
                Some(item) => split(item.value),
                None => (None, Vec::new(), ConfigShape::Absent),
            };
            out.push(ConfigEntry {
                field: blank_field(&name),
                value,
                children,
                shape,
                file: Some(config.path.clone()),
                writable: form_writable(config) && inline,
                // 字典里没有的键不猜语义：按原键名出卡片，也不显示解释
                known: false,
            });
        }
    }
    out
}
