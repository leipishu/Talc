//! 封面写回：改 frontmatter 的封面字段、移除字段、撤销，以及把本地图片导入封面文件夹。
//!
//! 与配置写回同一套纪律：只改命中的那一行，不重序列化；写前备份到
//! `.talc/backup/<时间戳>/<原相对路径>`；嵌套块（Hugo `cover: { image: ... }`）
//! 与点分字段一律拒绝，界面据此引导到编辑器。任何一步失败都返回 `applied = false`
//! 与原因码，不做「尽力修复」。

use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use talc_core::{codes, AppError, Result};
use talc_md::{set_field, split, FieldValue};
use ts_rs::TS;

use super::config::normalize_relative;

/// 一次封面写回的结果。`backup` 是写前备份相对仓库根的路径，撤销时原样传回。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverPatchResult {
    pub article: String,
    pub applied: bool,
    pub line: Option<u32>,
    /// 拒绝原因码：`nested` / `not_found` / `no_front_matter` / `bad_article` / `unwritable` / `empty`。
    pub reason: Option<String>,
    pub backup: Option<String>,
}

impl CoverPatchResult {
    pub(crate) fn refused(article: &str, reason: &str) -> Self {
        Self {
            article: article.to_string(),
            applied: false,
            line: None,
            reason: Some(reason.to_string()),
            backup: None,
        }
    }
}

/// 批量写入里的一条：哪篇文章、写哪个字段、值是什么。
#[derive(Debug, Clone, Deserialize, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CoverAssignItem {
    pub article: String,
    pub field: String,
    pub value: String,
}

fn stamp_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|delta| delta.as_millis())
        .unwrap_or(0)
}

/// 每次备份独占一个时间戳目录，返回（目录名, 目录绝对路径）。
fn fresh_backup_dir(root: &Path) -> Result<(String, std::path::PathBuf)> {
    let parent = root.join(".talc/backup");
    std::fs::create_dir_all(&parent).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    let base = stamp_millis();
    for attempt in 0..64u128 {
        let stamp = format!("{base}-{attempt}");
        let dir = parent.join(&stamp);
        match std::fs::create_dir(&dir) {
            Ok(()) => return Ok((stamp, dir)),
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(err) => return Err(AppError::io(codes::COVER_UNWRITABLE, &err)),
        }
    }
    Err(AppError::new(codes::COVER_UNWRITABLE, "no backup slot"))
}

/// 写前备份文本，返回备份相对仓库根的路径。
fn backup(root: &Path, relative: &str, text: &str) -> Result<String> {
    let (stamp, dir) = fresh_backup_dir(root)?;
    let target = dir.join(relative);
    if let Some(folder) = target.parent() {
        std::fs::create_dir_all(folder)
            .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    }
    std::fs::write(&target, text).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(format!(".talc/backup/{stamp}/{relative}"))
}

/// 写前备份二进制文件（删除 / 缩放封面图前调用），返回备份相对仓库根的路径。
pub(crate) fn backup_file(root: &Path, relative: &str) -> Result<String> {
    let (stamp, dir) = fresh_backup_dir(root)?;
    let target = dir.join(relative);
    if let Some(folder) = target.parent() {
        std::fs::create_dir_all(folder)
            .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    }
    let bytes = std::fs::read(root.join(relative))
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    std::fs::write(&target, bytes).map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(format!(".talc/backup/{stamp}/{relative}"))
}

/// 校验文章路径：仓库内、非隐藏目录、Markdown 文件、确实存在。
fn article_path(root: &Path, article: &str) -> Option<String> {
    let path = normalize_relative(article)?;
    let lower = path.to_ascii_lowercase();
    if !(lower.ends_with(".md") || lower.ends_with(".mdx")) {
        return None;
    }
    if path.split('/').any(|part| part.starts_with('.')) {
        return None;
    }
    root.join(&path).is_file().then_some(path)
}

/// 顶层键所在行号（`lines` 下标）。缩进的同名键是嵌套字段，不算。
fn top_key_line(lines: &[&str], key: &str) -> Option<usize> {
    lines.iter().position(|line| {
        let trimmed = line.trim_start();
        if line.len() != trimmed.len() {
            return false;
        }
        let rest = if let Some(after) = trimmed.strip_prefix('"') {
            match after.split_once('"') {
                Some((name, tail)) => (name == key).then_some(tail),
                None => None,
            }
            .and_then(|tail| tail.trim_start().strip_prefix(':'))
        } else {
            trimmed
                .strip_prefix(key)
                .and_then(|rest| rest.strip_prefix(':'))
        };
        rest.is_some()
    })
}

/// 顶层键后面是否跟着缩进块（对象或块列表）：这种结构不能按标量改写。
fn has_nested_block(lines: &[&str], index: usize) -> bool {
    let next = lines[index + 1..]
        .iter()
        .find(|line| !line.trim().is_empty() && !line.trim_start().starts_with('#'));
    match next {
        None => false,
        Some(line) => line.len() > line.trim_start().len(),
    }
}

fn format_scalar(value: &str, original: &str) -> String {
    let quote = original
        .chars()
        .find(|ch| *ch == '"' || *ch == '\'')
        .filter(|_| {
            original.trim_start().starts_with('"') || original.trim_start().starts_with('\'')
        });
    let needs_quote = value.is_empty()
        || value.contains(" #")
        || value.contains(": ")
        || value.starts_with([
            '#', '-', '?', ':', '[', '{', '!', '&', '*', '|', '>', '@', '`', '"', '\'',
        ]);
    match quote {
        Some(ch) if !value.contains(ch) => format!("{ch}{value}{ch}"),
        _ if needs_quote || value.contains('"') => {
            let escaped = value.replace('\\', "\\\\").replace('"', "\\\"");
            format!("\"{escaped}\"")
        }
        _ => value.to_string(),
    }
}

/// 把冒号后的部分拆成「值区」与「尾随注释」。引号里的 `#` 不算注释。
fn split_comment(rest: &str) -> (&str, &str) {
    let mut quote: Option<char> = None;
    let mut prev_space = false;
    for (index, ch) in rest.char_indices() {
        match quote {
            Some(active) => {
                if ch == active {
                    quote = None;
                }
            }
            None => {
                if ch == '"' || ch == '\'' {
                    quote = Some(ch);
                } else if ch == '#' && prev_space && index > 0 {
                    let cut = index - 1;
                    return (&rest[..cut], &rest[cut..]);
                }
            }
        }
        prev_space = ch.is_whitespace();
    }
    (rest, "")
}

/// 只替换一行里的值，保留冒号后的空格、原引号风格与行尾注释。
fn rewrite_line(line: &str, field: &str, value: &str) -> String {
    let rest = line.split_once(':').map(|(_, rest)| rest).unwrap_or("");
    let (region, comment) = split_comment(rest);
    let trimmed = region.trim();
    let leading = &region[..region.len() - region.trim_start().len()];
    let trailing = &region[region.trim_end().len()..];
    let replacement = format_scalar(value, trimmed);
    format!("{field}:{leading}{replacement}{trailing}{comment}")
}

/// 改一篇文章的封面字段。字段必须是顶层标量键；嵌套或点分字段拒绝。
pub fn assign_cover(
    root: &Path,
    article: &str,
    field: &str,
    value: &str,
) -> Result<CoverPatchResult> {
    let value = value.trim();
    if value.is_empty() {
        return Ok(CoverPatchResult::refused(article, "empty"));
    }
    let Some(relative) = article_path(root, article) else {
        return Ok(CoverPatchResult::refused(article, "bad_article"));
    };
    let field = field.trim();
    if field.is_empty() || field.contains('.') || field.contains(':') || field.contains(' ') {
        return Ok(CoverPatchResult::refused(&relative, "nested"));
    }

    let text = std::fs::read_to_string(root.join(&relative))
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    let front = split(&text);
    let newline = if text.contains("\r\n") { "\r\n" } else { "\n" };

    let patched = if !front.present {
        let line = format!("{field}: {}", format_scalar(value, ""));
        format!("---{newline}{line}{newline}---{newline}{text}")
    } else {
        let lines: Vec<&str> = front.inner.lines().collect();
        if let Some(index) = top_key_line(&lines, field) {
            if has_nested_block(&lines, index) {
                return Ok(CoverPatchResult::refused(&relative, "nested"));
            }
            let mut inner: Vec<String> = lines.iter().map(|line| (*line).to_string()).collect();
            inner[index] = rewrite_line(lines[index], field, value);
            let joined = inner.join(newline);
            format!("---{newline}{joined}{newline}---{newline}{}", front.body)
        } else {
            let formatted = format_scalar(value, "");
            set_field(&text, field, &FieldValue::Text(formatted))
        }
    };

    let line = patched
        .lines()
        .position(|line| line.starts_with(&format!("{field}:")))
        .map(|index| (index + 1) as u32);
    let backup_rel = backup(root, &relative, &text)?;
    std::fs::write(root.join(&relative), patched)
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(CoverPatchResult {
        article: relative,
        applied: true,
        line,
        reason: None,
        backup: Some(backup_rel),
    })
}

/// 移除封面字段所在行。只认顶层标量键；字段本来就不存在时视为成功但不写盘。
pub fn remove_cover(root: &Path, article: &str, field: &str) -> Result<CoverPatchResult> {
    let Some(relative) = article_path(root, article) else {
        return Ok(CoverPatchResult::refused(article, "bad_article"));
    };
    let field = field.trim();
    if field.is_empty() || field.contains('.') || field.contains(':') || field.contains(' ') {
        return Ok(CoverPatchResult::refused(&relative, "nested"));
    }
    let text = std::fs::read_to_string(root.join(&relative))
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    let front = split(&text);
    if !front.present {
        return Ok(CoverPatchResult::refused(&relative, "no_front_matter"));
    }
    let newline = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let lines: Vec<&str> = front.inner.lines().collect();
    let Some(index) = top_key_line(&lines, field) else {
        return Ok(CoverPatchResult::refused(&relative, "not_found"));
    };
    if has_nested_block(&lines, index) {
        return Ok(CoverPatchResult::refused(&relative, "nested"));
    }
    let inner: Vec<&str> = lines
        .iter()
        .enumerate()
        .filter(|(at, _)| *at != index)
        .map(|(_, line)| *line)
        .collect();
    let patched = format!(
        "---{newline}{}{newline}---{newline}{}",
        inner.join(newline),
        front.body
    );
    let backup_rel = backup(root, &relative, &text)?;
    std::fs::write(root.join(&relative), patched)
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(CoverPatchResult {
        article: relative,
        applied: true,
        line: Some((index + 2) as u32),
        reason: None,
        backup: Some(backup_rel),
    })
}

/// 把封面字段留空（保留键、引号风格与行尾注释）。删除封面时用它清理正在使用的文章。
pub fn clear_cover(root: &Path, article: &str, field: &str) -> Result<CoverPatchResult> {
    let Some(relative) = article_path(root, article) else {
        return Ok(CoverPatchResult::refused(article, "bad_article"));
    };
    let field = field.trim();
    if field.is_empty() || field.contains('.') || field.contains(':') || field.contains(' ') {
        return Ok(CoverPatchResult::refused(&relative, "nested"));
    }
    let text = std::fs::read_to_string(root.join(&relative))
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    let front = split(&text);
    if !front.present {
        return Ok(CoverPatchResult::refused(&relative, "no_front_matter"));
    }
    let newline = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let lines: Vec<&str> = front.inner.lines().collect();
    let Some(index) = top_key_line(&lines, field) else {
        return Ok(CoverPatchResult::refused(&relative, "not_found"));
    };
    if has_nested_block(&lines, index) {
        return Ok(CoverPatchResult::refused(&relative, "nested"));
    }
    let mut inner: Vec<String> = lines.iter().map(|line| (*line).to_string()).collect();
    inner[index] = rewrite_line(lines[index], field, "");
    let joined = inner.join(newline);
    let patched = format!("---{newline}{joined}{newline}---{newline}{}", front.body);
    let backup_rel = backup(root, &relative, &text)?;
    std::fs::write(root.join(&relative), patched)
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(CoverPatchResult {
        article: relative,
        applied: true,
        line: Some((index + 2) as u32),
        reason: None,
        backup: Some(backup_rel),
    })
}

/// 批量写入：逐条执行，失败不中断其余条目。
pub fn assign_covers(root: &Path, items: &[CoverAssignItem]) -> Vec<CoverPatchResult> {
    items
        .iter()
        .map(
            |item| match assign_cover(root, &item.article, &item.field, &item.value) {
                Ok(result) => result,
                Err(_) => CoverPatchResult::refused(&item.article, "unwritable"),
            },
        )
        .collect()
}

/// 按备份还原一篇文章。备份路径必须落在 `.talc/backup/` 下。
pub fn undo_cover(root: &Path, backup_rel: &str) -> Result<String> {
    let cleaned = normalize_relative(backup_rel)
        .ok_or_else(|| AppError::new(codes::COVER_CONFIG_INVALID, "bad backup path"))?;
    let parts: Vec<&str> = cleaned.split('/').collect();
    if parts.len() < 4 || parts[0] != ".talc" || parts[1] != "backup" {
        return Err(AppError::new(
            codes::COVER_CONFIG_INVALID,
            "not a backup path",
        ));
    }
    let original = parts[3..].join("/");
    if normalize_relative(&original).is_none() {
        return Err(AppError::new(
            codes::COVER_CONFIG_INVALID,
            "bad backup path",
        ));
    }
    let content = std::fs::read(root.join(&cleaned))
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    std::fs::write(root.join(&original), content)
        .map_err(|err| AppError::io(codes::COVER_UNWRITABLE, &err))?;
    Ok(original)
}
