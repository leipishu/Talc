//! 写回：只改命中的那一行，其余字节不动。
//!
//! 不做「解析 → 重新序列化」：那样会把注释、键序、引号风格全洗掉，用户
//! `git diff` 一看就是整文件重写。这里定位到值所在的字节区间，替换它，
//! 前后原样保留。
//!
//! 只支持标量。`cascade`、`menus` 这类嵌套结构一律拒绝（`Refused`），
//! 界面据此提示「请在编辑器中修改」。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use crate::config::{indent_of, is_block_header};
use crate::dict::ConfigKind;
use crate::profile::{detect, ConfigFormat, ConfigRole, ParseMode};

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct PatchResult {
    pub applied: bool,
    /// 改动落在第几行（1 起），便于界面回显与 diff。
    pub line: Option<u32>,
    /// 拒绝的原因码：`read_only` / `not_found` / `nested` / `unknown_file`。
    pub reason: Option<String>,
}

impl PatchResult {
    pub(crate) fn ok(line: usize) -> Self {
        Self {
            applied: true,
            line: Some(line as u32 + 1),
            reason: None,
        }
    }

    pub(crate) fn refused(reason: &str) -> Self {
        Self {
            applied: false,
            line: None,
            reason: Some(reason.to_string()),
        }
    }
}

/// 行内值的字节区间。`None` 表示这一行只是块头（没有值）。
fn value_span(line: &str, key: &str) -> Option<(usize, usize)> {
    let mut cursor = line.len() - line.trim_start().len();

    if line[cursor..].starts_with('"') {
        cursor += 1;
    }
    if !line[cursor..].starts_with(key) {
        return None;
    }
    cursor += key.len();
    if line[cursor..].starts_with('"') {
        cursor += 1;
    }

    let rest = &line[cursor..];
    let skipped = rest.len() - rest.trim_start().len();
    cursor += skipped;
    if !line[cursor..].starts_with(':') && !line[cursor..].starts_with('=') {
        return None;
    }
    cursor += 1;

    let rest = &line[cursor..];
    let skipped = rest.len() - rest.trim_start().len();
    cursor += skipped;

    let mut end = line.len();
    if let Some(comment) = line[cursor..].find(" #") {
        end = cursor + comment;
    }
    while end > cursor && (line.as_bytes()[end - 1] == b' ' || line.as_bytes()[end - 1] == b',') {
        end -= 1;
    }

    (end > cursor).then_some((cursor, end))
}

/// 找到键所在的行与值的区间。层数不限，`offset` 把局部行号换回全局行号。
fn locate_in(lines: &[&str], parts: &[&str], offset: usize) -> Option<(usize, (usize, usize))> {
    let (head, rest) = parts.split_first()?;

    if rest.is_empty() {
        return lines
            .iter()
            .enumerate()
            .find_map(|(index, line)| value_span(line, head).map(|span| (offset + index, span)));
    }

    let start = lines
        .iter()
        .position(|line| is_block_header(line.trim(), head))?;
    let base = indent_of(lines[start]);
    let end = lines[start + 1..]
        .iter()
        .position(|line| !line.trim().is_empty() && indent_of(line) <= base)
        .map(|index| start + 1 + index)
        .unwrap_or(lines.len());

    locate_in(&lines[start + 1..end], rest, offset + start + 1)
}

fn locate(lines: &[&str], key: &str) -> Option<(usize, (usize, usize))> {
    let parts: Vec<&str> = key.split('.').collect();
    locate_in(lines, &parts, 0)
}

/// 写回时的值格式：数字与布尔不加引号，文本按原行的引号风格来。
fn format_value(kind: ConfigKind, value: &str, original: &str) -> String {
    let trimmed = value.trim();
    match kind {
        ConfigKind::Number => trimmed.to_string(),
        ConfigKind::Flag => {
            if trimmed == "true" || trimmed == "false" {
                trimmed.to_string()
            } else {
                "true".to_string()
            }
        }
        ConfigKind::List => {
            let inner = trimmed.trim_start_matches('[').trim_end_matches(']').trim();
            format!("[{inner}]")
        }
        _ => {
            // 原行带引号就继续带；空值与含冒号的值必须带，否则 YAML 解析不出来
            let quoted = original.starts_with('"') || trimmed.is_empty() || trimmed.contains(':');
            if quoted {
                format!("\"{}\"", trimmed.trim_matches('"'))
            } else {
                trimmed.to_string()
            }
        }
    }
}

/// 写前备份：`<root>/.talc/backup/<毫秒时间戳>/<原相对路径>`。
fn backup(root: &Path, relative: &str, text: &str) -> Result<()> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|delta| delta.as_millis())
        .unwrap_or(0);
    let target: PathBuf = root
        .join(".talc/backup")
        .join(stamp.to_string())
        .join(relative);

    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))?;
    }
    std::fs::write(&target, text).map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))
}

/// 把一段文本里的某个键替换掉，返回（新文本, 行号）。不做 IO。
pub(crate) fn apply(
    text: &str,
    key: &str,
    value: &str,
    kind: ConfigKind,
) -> Option<(String, usize)> {
    let lines: Vec<&str> = text.lines().collect();
    let (index, (start, end)) = locate(&lines, key)?;

    let line = lines[index];
    let replacement = format_value(kind, value, &line[start..end]);
    let mut out: Vec<String> = lines.iter().map(|item| item.to_string()).collect();
    out[index] = format!("{}{}{}", &line[..start], replacement, &line[end..]);

    let mut body = out.join("\n");
    if text.ends_with('\n') {
        body.push('\n');
    }
    Some((body, index))
}

/// 写前备份原始内容，再落盘新内容。
pub(crate) fn write_patched(root: &Path, file: &str, original: &str, patched: &str) -> Result<()> {
    backup(root, file, original)?;
    std::fs::write(root.join(file), patched)
        .map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))
}

/// 改一个标量。`file` 必须是画像里登记过、且 `writable` 的配置文件。
pub fn patch_config(root: &Path, file: &str, key: &str, value: &str) -> Result<PatchResult> {
    let Some(profile) = detect(root) else {
        return Ok(PatchResult::refused("unknown_file"));
    };

    let Some(config) = profile.configs.iter().find(|item| item.path == file) else {
        return Ok(PatchResult::refused("unknown_file"));
    };
    if !config.writable || config.parse != ParseMode::Strict {
        return Ok(PatchResult::refused("read_only"));
    }
    if matches!(config.role, ConfigRole::Data | ConfigRole::I18n) {
        // 数据表的结构是「条目 → 字段」，不是「键 → 标量」，这一期不做。
        return Ok(PatchResult::refused("nested"));
    }

    let path = root.join(file);
    let text = std::fs::read_to_string(&path)
        .map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))?;

    let kind = crate::dict::fields_for(profile.id)
        .iter()
        .find(|field| field.key == key)
        .map(|field| field.kind)
        .unwrap_or(ConfigKind::Text);

    let Some((body, index)) = apply(&text, key, value, kind) else {
        // 键在文件里是块，或压根没有：都不猜，交给用户
        return Ok(PatchResult::refused("not_found"));
    };

    write_patched(root, file, &text, &body)?;
    Ok(PatchResult::ok(index))
}

/// 配置文件列表里能写的那些，给界面做下拉用。
pub fn writable_configs(root: &Path) -> Vec<String> {
    detect(root)
        .map(|profile| {
            profile
                .configs
                .into_iter()
                .filter(|item| item.writable && item.parse == ParseMode::Strict)
                .filter(|item| item.format != ConfigFormat::Ts && item.format != ConfigFormat::Js)
                .map(|item| item.path)
                .collect()
        })
        .unwrap_or_default()
}
