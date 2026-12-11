//! 写回：只改命中的那一行，其余字节不动。
//!
//! 不做「解析 → 重新序列化」：那样会把注释、键序、引号风格全洗掉，用户
//! `git diff` 一看就是整文件重写。这里定位到值所在的字节区间，替换它，
//! 前后原样保留。
//!
//! 支持 YAML / TOML / JSON 与 TS/JS 配置（它们的键值同样是 `key: value`）。
//! 只认写在一行里的值：块（`cascade:` 下面一坨）与块列表（`tags:` 下面一串
//! `- x`）一律拒绝（`Refused`），界面据此把用户送去代码编辑器。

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

    /// 整份写入：没有"改在哪一行"这回事，行号留空。
    pub(crate) fn written() -> Self {
        Self {
            applied: true,
            line: None,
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
///
/// JSON 没有行尾注释：值里的 ` #` / ` //` 是正文，不能当注释切掉。
fn value_span(line: &str, key: &str, json: bool) -> Option<(usize, usize)> {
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

    // 行尾注释不算值：YAML 的 ` # 说明`、TS 的 `, // 说明`。
    // 只认"空格 + 标记"，`https://x` 这类值不会被切开。JSON 没有注释，整行都是值。
    let mut end = line.len();
    if !json {
        for marker in [" #", " //"] {
            if let Some(at) = line[cursor..].find(marker) {
                end = end.min(cursor + at);
            }
        }
    }
    while end > cursor && (line.as_bytes()[end - 1] == b' ' || line.as_bytes()[end - 1] == b',') {
        end -= 1;
    }

    (end > cursor).then_some((cursor, end))
}

/// 找到键所在的行与值的区间。层数不限，`offset` 把局部行号换回全局行号。
fn locate_in(
    lines: &[&str],
    parts: &[&str],
    offset: usize,
    json: bool,
) -> Option<(usize, (usize, usize))> {
    let (head, rest) = parts.split_first()?;

    if rest.is_empty() {
        return lines.iter().enumerate().find_map(|(index, line)| {
            value_span(line, head, json).map(|span| (offset + index, span))
        });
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

    locate_in(&lines[start + 1..end], rest, offset + start + 1, json)
}

fn locate(lines: &[&str], key: &str, json: bool) -> Option<(usize, (usize, usize))> {
    let parts: Vec<&str> = key.split('.').collect();
    locate_in(lines, &parts, 0, json)
}

/// 写回时的值格式：数字与布尔不加引号；文本沿用原行的引号风格
/// （YAML 常用双引号，TS 里单引号与反引号都很常见）；列表按项重新拼。
///
/// `json` 只影响文本与列表：JSON 只认双引号，内部引号必须转义，
/// 否则改一个带引号的值就会让整份文件解析失败。
fn format_value(kind: ConfigKind, value: &str, original: &str, json: bool) -> String {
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
        ConfigKind::List if json => format_json_list(trimmed, original),
        ConfigKind::List => format_list(trimmed, original),
        _ if json => format_json_text(trimmed),
        _ => format_text(trimmed, original),
    }
}

/// JSON 字符串：只能是双引号，内部的双引号与反斜杠要转义。
fn format_json_text(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}

/// JSON 列表：原列表带引号就整列按字符串写，否则按项保留数字 / 布尔 / null。
fn format_json_list(trimmed: &str, original: &str) -> String {
    let inner = trimmed.trim_start_matches('[').trim_end_matches(']').trim();
    if inner.is_empty() {
        return "[]".to_string();
    }
    let quoted = original.contains('"') || original.contains('\'');
    let items: Vec<String> = inner
        .split(['、', ','])
        .map(|item| item.trim().trim_matches('"').trim_matches('\''))
        .filter(|item| !item.is_empty())
        .map(|item| {
            if quoted || !is_json_literal(item) {
                format_json_text(item)
            } else {
                item.to_string()
            }
        })
        .collect();
    format!("[{}]", items.join(", "))
}

fn is_json_literal(item: &str) -> bool {
    item == "true" || item == "false" || item == "null" || item.parse::<f64>().is_ok()
}

/// 文本值：原行带引号就继续用同一种引号。
///
/// 以前只认双引号，TS 里 `lang: 'zh-CN'` 改完会变成裸的 `zh-CN`——那是一个
/// 标识符，构建直接报错。反引号同理（模板字符串），一并保留。
fn format_text(trimmed: &str, original: &str) -> String {
    let unquoted = trimmed
        .trim_matches('"')
        .trim_matches('\'')
        .trim_matches('`')
        .to_string();
    let quote = original
        .chars()
        .next()
        .filter(|ch| matches!(ch, '"' | '\'' | '`'));
    // 值里带着同一种引号就换一种：`Don't` 写进 `'…'` 会把字符串截断
    let quote = quote.map(|ch| {
        if unquoted.contains(ch) {
            if ch == '\'' {
                '"'
            } else {
                '\''
            }
        } else {
            ch
        }
    });
    // 空值与含冒号的值必须带引号，否则 YAML / TOML 解析不出来
    let needed = unquoted.is_empty() || unquoted.contains(':') || unquoted.contains(" #");
    match quote {
        Some(ch) => format!("{ch}{unquoted}{ch}"),
        None if needed => format!("\"{unquoted}\""),
        None => unquoted,
    }
}

/// 列表：界面上显示成 `a、b`，写回要还原成 `[a, b]`。
///
/// 以前直接把输入塞进方括号，`[a、b]` 在 YAML 里是"一个元素"而不是两个——
/// 用户以为加了标签，实际只多了一个叫 `a、b` 的标签。
fn format_list(trimmed: &str, original: &str) -> String {
    let inner = trimmed.trim_start_matches('[').trim_end_matches(']').trim();
    if inner.is_empty() {
        return "[]".to_string();
    }
    // 原行带引号就继续带：字符串列表在 YAML / TS 里都该有引号
    let quote = if original.contains('"') {
        Some('"')
    } else if original.contains('\'') {
        Some('\'')
    } else {
        None
    };
    let items: Vec<String> = inner
        .split(['、', ','])
        .map(|item| item.trim().trim_matches('"').trim_matches('\''))
        .filter(|item| !item.is_empty())
        .map(|item| match quote {
            Some(ch) => format!("{ch}{item}{ch}"),
            None => item.to_string(),
        })
        .collect();
    format!("[{}]", items.join(", "))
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

/// 字典里没收录的键：按原值的写法判断该按哪种类型写回。
///
/// 只靠字典会把所有未收录的键当文本，`exclude: ["a.md"]` 改一次就变成
/// `"a.md、b.md"` 一个字符串——YAML 不报错，构建时的行为却变了。
fn infer_kind(original: &str) -> ConfigKind {
    let value = original.trim();
    if value.starts_with('[') {
        return ConfigKind::List;
    }
    if value == "true" || value == "false" {
        return ConfigKind::Flag;
    }
    if value.parse::<f64>().is_ok() {
        return ConfigKind::Number;
    }
    ConfigKind::Text
}

/// 把一段文本里的某个键替换掉，返回（新文本, 行号）。不做 IO。
pub(crate) fn apply(
    text: &str,
    key: &str,
    value: &str,
    kind: ConfigKind,
    json: bool,
) -> Option<(String, usize)> {
    let lines: Vec<&str> = text.lines().collect();
    let (index, (start, end)) = locate(&lines, key, json)?;

    let line = lines[index];
    let original = &line[start..end];
    let kind = if kind == ConfigKind::Text {
        infer_kind(original)
    } else {
        kind
    };
    let replacement = format_value(kind, value, original, json);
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

/// 改一个标量。`file` 必须是画像里登记过、且允许表单改写的配置文件。
pub fn patch_config(root: &Path, file: &str, key: &str, value: &str) -> Result<PatchResult> {
    let Some(profile) = detect(root) else {
        return Ok(PatchResult::refused("unknown_file"));
    };

    let Some(config) = profile.configs.iter().find(|item| item.path == file) else {
        return Ok(PatchResult::refused("unknown_file"));
    };
    if !config.writable || config.parse == ParseMode::ReadOnly {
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

    let json = config.format == ConfigFormat::Json;
    let Some((body, index)) = apply(&text, key, value, kind, json) else {
        // 键在文件里是块，或压根没有：都不猜，交给用户
        return Ok(PatchResult::refused("not_found"));
    };

    // 补丁是逐字节替换：数字框里填了非数字、JSON 里塞进裸标识符，都会让整份文件
    // 解析失败。宁可拒绝，也不留一份读不出来的配置。
    if json && serde_json::from_str::<serde_json::Value>(&body).is_err() {
        return Ok(PatchResult::refused("invalid_json"));
    }

    write_patched(root, file, &text, &body)?;
    Ok(PatchResult::ok(index))
}
