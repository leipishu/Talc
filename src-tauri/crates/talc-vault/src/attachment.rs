//! 附件与冲突副本：库内相对路径、重名加序号、base64 解码。

use std::fs;
use std::path::{Path, PathBuf};

use talc_core::{codes, AppError, Result};

use crate::io::write_text;

const CONFLICT_DIR: &str = ".talc/conflicts";
const ASSET_DIR: &str = "assets";

fn safe_relative(input: &str) -> Result<PathBuf> {
    let path = Path::new(input.trim());
    if input.trim().is_empty() || path.is_absolute() {
        return Err(AppError::new(codes::PATH_OUTSIDE, input.to_string()));
    }
    if path.components().any(|part| {
        matches!(
            part,
            std::path::Component::ParentDir
                | std::path::Component::RootDir
                | std::path::Component::Prefix(_)
        )
    }) {
        return Err(AppError::new(codes::PATH_OUTSIDE, input.to_string()));
    }
    Ok(path.to_path_buf())
}

/// 落一张附件（粘贴/拖入的图片）。`base64` 可以带 `data:` 前缀。
/// 返回相对库根的路径，正文里直接写成 `![[assets/xxx.png]]`。
pub fn save_attachment(root: &Path, name: &str, base64: &str, dir: Option<&str>) -> Result<String> {
    let bytes = decode_base64(base64)?;
    if bytes.is_empty() {
        return Err(AppError::new(codes::FILE_EMPTY, name.to_string()));
    }

    let relative = safe_relative(dir.unwrap_or(ASSET_DIR))?;
    let dir = root.join(&relative);
    fs::create_dir_all(&dir).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;

    let safe = sanitize_name(name);
    let mut target = dir.join(&safe);
    let mut bump = 2;
    while target.exists() {
        target = dir.join(numbered(&safe, bump));
        bump += 1;
    }

    fs::write(&target, &bytes).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    let file = target
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or(safe);
    let prefix = relative.to_string_lossy().replace('\\', "/");
    Ok(format!("{prefix}/{file}"))
}

/// 覆盖磁盘之前，先把磁盘上的版本留一份到 `.talc/conflicts/`。
/// 返回相对路径，前端可以告诉用户备份在哪儿。
pub fn write_conflict(root: &Path, name: &str, content: &str) -> Result<String> {
    let dir = root.join(CONFLICT_DIR);
    fs::create_dir_all(&dir).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let safe = sanitize_name(name);
    let file = format!("{stamp}-{safe}");
    write_text(&dir.join(&file), content)?;
    Ok(format!("{CONFLICT_DIR}/{file}"))
}

/// 文件名里不允许出现分隔符，其余保留——中文、空格都交给文件系统。
fn sanitize_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "untitled".to_string()
    } else {
        trimmed.to_string()
    }
}

/// `a.png` + 2 → `a 2.png`
fn numbered(name: &str, index: u32) -> String {
    match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => format!("{stem} {index}.{ext}"),
        _ => format!("{name} {index}"),
    }
}

/// 标准 base64（可带 `data:` 前缀与换行）。不引依赖，二十行足够。
pub(crate) fn decode_base64(input: &str) -> Result<Vec<u8>> {
    let payload = input.rsplit(',').next().unwrap_or(input);
    let mut out = Vec::with_capacity(payload.len() * 3 / 4);
    let mut buffer: u32 = 0;
    let mut bits = 0;

    for byte in payload.bytes() {
        let value = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' => break,
            b'\n' | b'\r' | b' ' | b'\t' => continue,
            _ => {
                return Err(AppError::new(
                    codes::FILE_BAD_BASE64,
                    (byte as char).to_string(),
                ))
            }
        };

        buffer = (buffer << 6) | u32::from(value);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buffer >> bits) & 0xff) as u8);
        }
    }

    Ok(out)
}
