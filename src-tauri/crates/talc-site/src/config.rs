//! 读站点配置：把字典里的键映射到仓库里真实存在的值。
//!
//! 只读，不写。值读取是「逐行找键」，不是完整解析：顶层键、以及一层嵌套
//! （`params.author`、`themeConfig.sidebar`）能读出来，更深的留给写回那一期。
//! 对 TS/JS 配置同样有效，只是 `writable = false`，界面必须如实标注。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

use crate::dict::{self, ConfigFieldView, ConfigKind, Risk};
use crate::profile::{detect, ConfigFormat, ConfigRole};

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ConfigEntry {
    pub field: ConfigFieldView,
    /// 没找到就是 `None`，界面显示「未设置」而不是空字符串。
    pub value: Option<String>,
    /// 值来自哪个文件。多文件覆盖时（`hugo.toml` + `config/_default/params.yaml`）
    /// 这是真正生效的那一个。
    pub file: Option<String>,
    pub writable: bool,
    /// 字典里有没有这个键。没有的按原键名显示，并标「未收录」。
    pub known: bool,
}

/// `key: value` / `key = value` / `"key": "value"` 三种写法都认。
fn scalar_line(line: &str, key: &str) -> Option<String> {
    let rest = line.strip_prefix('"').unwrap_or(line);
    let rest = rest.strip_prefix(key)?;
    let rest = rest.strip_prefix('"').unwrap_or(rest);
    let rest = rest.trim_start();
    let rest = rest.strip_prefix(':').or_else(|| rest.strip_prefix('='))?;

    let value = rest.trim();
    // YAML 行尾注释：`title: x # 说明`
    let value = value.split(" #").next().unwrap_or(value).trim();
    let value = value.trim_end_matches(',').trim();
    let value = value.trim_matches('"').trim_matches('\'').trim();

    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

pub(crate) fn indent_of(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

/// `params:` / `[params]` / `"params": {` 都算块头。
pub(crate) fn is_block_header(line: &str, key: &str) -> bool {
    let trimmed = line.trim();

    if let Some(head) = trimmed.strip_suffix(':') {
        if head.trim() == key {
            return true;
        }
    }
    if let Some(head) = trimmed.strip_suffix('{') {
        if head.trim().trim_end_matches(':').trim().trim_matches('"') == key {
            return true;
        }
    }
    // TOML 的表头可以带点：`[markup.goldmark]` 这一段叫 goldmark
    if trimmed.starts_with('[') && trimmed.ends_with(']') {
        let inner = &trimmed[1..trimmed.len() - 1];
        return inner
            .split('.')
            .next_back()
            .map(|last| last.trim() == key)
            .unwrap_or(false);
    }
    false
}

/// 同一个键可能在多处出现（`themeConfig.navbar.title` 与站点 `title`）。
/// 取缩进最浅的那一处：TS 配置整体缩进两格，嵌套的键一定更深。
fn shallowest<'a>(lines: impl Iterator<Item = &'a str>, key: &str) -> Option<String> {
    let mut best: Option<(usize, String)> = None;
    for line in lines {
        let trimmed = line.trim_start();
        let indent = line.len() - trimmed.len();
        let Some(value) = scalar_line(trimmed, key) else {
            continue;
        };
        if best.as_ref().map(|(at, _)| indent < *at).unwrap_or(true) {
            best = Some((indent, value));
        }
    }
    best.map(|(_, value)| value)
}

/// 块的位置：块头下一行开始，块头的缩进作为边界。
fn block_at(lines: &[&str], head: &str) -> Option<(usize, usize)> {
    lines.iter().enumerate().find_map(|(index, line)| {
        let trimmed = line.trim_start();
        is_block_header(trimmed, head).then(|| (index + 1, line.len() - trimmed.len()))
    })
}

/// 一行里的键名：`author: x` → `author`，`"label": "x"` → `label`。
fn key_name(line: &str) -> Option<String> {
    let name = line
        .split([':', '='])
        .next()
        .unwrap_or("")
        .trim()
        .trim_matches('"')
        .to_string();
    (!name.is_empty()).then_some(name)
}

/// 整个文件就是一个块（`config/_default/menus.yaml`）：只看顶层键。
fn file_summary(lines: &[&str]) -> Option<String> {
    let mut keys: Vec<String> = Vec::new();
    for line in lines {
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if indent_of(line) > 0 {
            continue;
        }
        if let Some(name) = key_name(trimmed) {
            if !keys.contains(&name) {
                keys.push(name);
            }
        }
        if keys.len() >= 4 {
            break;
        }
    }
    if keys.is_empty() {
        None
    } else {
        Some(format!("{{ {} }}", keys.join(", ")))
    }
}

/// 块没有标量值，就给一个子键摘要：`{ tag, category }`。
/// 比显示「未设置」诚实——用户看得出来这里确实有东西。
fn block_summary(lines: &[&str], base: usize) -> Option<String> {
    let mut keys: Vec<String> = Vec::new();
    for line in lines {
        let trimmed = line.trim_start();
        if trimmed.is_empty() {
            continue;
        }
        // 缩进回到父层，说明这个块已经结束
        if indent_of(line) <= base {
            break;
        }
        if let Some(name) = key_name(trimmed) {
            if !keys.contains(&name) {
                keys.push(name);
            }
        }
        if keys.len() >= 4 {
            break;
        }
    }
    if keys.is_empty() {
        None
    } else {
        Some(format!("{{ {} }}", keys.join(", ")))
    }
}

/// 显示用的值：列表拆成 `a、b`，其余原样。
///
/// 之前把 `["a","b"]` 原样显示出来，卡片里挤成一行看不出是什么。
fn pretty(value: &str) -> String {
    let trimmed = value.trim();
    if !(trimmed.starts_with('[') && trimmed.ends_with(']')) {
        return trimmed.to_string();
    }

    let inner = trimmed.trim_start_matches('[').trim_end_matches(']').trim();
    if inner.is_empty() {
        return trimmed.to_string();
    }
    inner
        .split(',')
        .map(|item| item.trim().trim_matches('"').trim_matches('\''))
        .filter(|item| !item.is_empty())
        .collect::<Vec<&str>>()
        .join("、")
}

/// 按点分路径逐层往下找。层数不限：`markup.goldmark.renderer.unsafe` 也能读到。
///
/// 每一层都先看有没有标量（`title: x`），再看是不是块头（`params:` / `[params]` /
/// `"params": {`）。块内只保留缩进更深的行，下一层在缩小后的窗口里继续找。
fn resolve(lines: &[&str], parts: &[&str]) -> Option<String> {
    let (head, rest) = parts.split_first()?;

    if let Some(value) = shallowest(lines.iter().copied(), head) {
        if rest.is_empty() {
            return Some(pretty(&value));
        }
        // 值是 `{` / `[` 说明块头写在同一行，还要继续往下
        if value != "{" && value != "[" {
            return None;
        }
    }

    let (start, base) = block_at(lines, head)?;
    let body: Vec<&str> = lines[start..]
        .iter()
        .take_while(|line| line.trim().is_empty() || indent_of(line) > base)
        .copied()
        .collect();

    if rest.is_empty() {
        return block_summary(&body, base);
    }
    resolve(&body, rest)
}

pub(crate) fn value_at(text: &str, key: &str) -> Option<String> {
    let lines: Vec<&str> = text.lines().collect();
    let parts: Vec<&str> = key.split('.').collect();
    resolve(&lines, &parts)
}

/// 拆分文件自带命名空间：`config/_default/params.yaml` 里没有 `params:` 头，
/// 它的顶层键就等同于 `params.*`。
fn file_prefix(path: &str) -> Option<&str> {
    let name = path.strip_prefix("config/_default/")?;
    name.split('.').next()
}

/// 一个站点的全部配置项：字典顺序，值来自真实文件。
pub fn site_config(root: &Path) -> Vec<ConfigEntry> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };

    // 只读一次：一份配置要匹配几十个键，重复读盘没有意义。
    let files: Vec<(String, String, bool)> = profile
        .configs
        .iter()
        .filter(|item| matches!(item.role, ConfigRole::Site | ConfigRole::Theme))
        .filter_map(|item| {
            let text = std::fs::read_to_string(root.join(&item.path)).ok()?;
            Some((item.path.clone(), text, item.writable))
        })
        .collect();

    dict::fields_for(profile.id)
        .iter()
        .map(|field| {
            let hit = files.iter().find_map(|(path, text, writable)| {
                let prefix = file_prefix(path);
                let key = match prefix {
                    Some(prefix) => field
                        .key
                        .strip_prefix(prefix)
                        .and_then(|rest| rest.strip_prefix('.'))
                        .unwrap_or(field.key),
                    None => field.key,
                };

                let value = value_at(text, key).or_else(|| {
                    // 文件本身就是这个块：`config/_default/menus.yaml` 的顶层键就是 menus.*
                    if prefix == Some(field.key) {
                        let lines: Vec<&str> = text.lines().collect();
                        file_summary(&lines)
                    } else {
                        None
                    }
                })?;

                Some((value, path.clone(), *writable))
            });

            let (value, file, writable) = match hit {
                Some((value, path, writable)) => (Some(value), Some(path), writable),
                None => (None, None, false),
            };

            ConfigEntry {
                field: dict::view(field),
                value,
                file,
                writable,
                known: true,
            }
        })
        .chain(unlisted(&profile, &files))
        .collect()
}

/// 文件里有、字典里没有的顶层键。只对 YAML / TOML / JSON 做：
/// TS 配置的顶层是 `export default {`，逐行猜没有意义。
fn unlisted(
    profile: &crate::profile::SiteProfile,
    files: &[(String, String, bool)],
) -> Vec<ConfigEntry> {
    let known: Vec<&str> = dict::fields_for(profile.id)
        .iter()
        .map(|field| field.key)
        .collect();

    let mut out = Vec::new();
    for (path, text, writable) in files {
        let Some(config) = profile.configs.iter().find(|item| &item.path == path) else {
            continue;
        };
        if !matches!(
            config.format,
            ConfigFormat::Yaml | ConfigFormat::Toml | ConfigFormat::Json
        ) {
            continue;
        }
        // 拆分文件属于字典里的某个块（`menus.yaml` → `menus`）：块内子键由用户定义，
        // 一个个列出来只是噪音。
        if let Some(prefix) = file_prefix(path) {
            if known.contains(&prefix) {
                continue;
            }
        }
        let lines: Vec<&str> = text.lines().collect();

        for line in &lines {
            let trimmed = line.trim_start();
            if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with('-') {
                continue;
            }
            if line.len() - trimmed.len() > 0 && !trimmed.starts_with('[') {
                continue;
            }
            let Some(name) = key_name(trimmed) else {
                continue;
            };
            let name = name
                .trim_start_matches('[')
                .trim_end_matches(']')
                .to_string();
            if name.is_empty() || known.contains(&name.as_str()) {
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

            out.push(ConfigEntry {
                field: ConfigFieldView {
                    key: name.clone(),
                    label: String::new(),
                    summary: String::new(),
                    kind: ConfigKind::Text,
                    example: None,
                    options: Vec::new(),
                    risk: Risk::Safe,
                    doc: None,
                },
                value: value_at(text, &name),
                file: Some(path.clone()),
                writable: *writable,
                known: false,
            });
        }
    }
    out
}
