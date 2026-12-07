//! 文本读写：编码识别、原子写、快照、文件指纹与新建/改名。

use std::fs;
use std::path::Path;

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use crate::snapshot;

/// 读文本。
///
/// "文件不存在"必须单独报 `file.not_found`：调用方（今日日记、从模板新建）
/// 靠这个码决定"没就建一个"。全都报 `file.unreadable` 的话，空库第一次点
/// 今日日记会变成一个错误弹窗，而不是把日记建出来。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DecodedText {
    pub text: String,
    /// "utf-8" | "utf-8-bom" | "gb18030" | "utf-16le" | "utf-16be"
    pub encoding: String,
}

/// 读文本并识别编码：BOM → UTF-8 → GB18030。GB18030 是超集，
/// 非法 UTF-8 一律按它解，避免中文笔记直接打不开。
pub fn read_text_detected(path: &Path) -> Result<DecodedText> {
    let bytes = fs::read(path).map_err(|err| match err.kind() {
        std::io::ErrorKind::NotFound => {
            AppError::new(codes::FILE_NOT_FOUND, path.display().to_string())
        }
        _ => AppError::io(codes::FILE_UNREADABLE, &err),
    })?;

    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let (text, _, _) = encoding_rs::UTF_8.decode(&bytes[3..]);
        return Ok(DecodedText {
            text: text.into_owned(),
            encoding: "utf-8-bom".to_string(),
        });
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (text, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return Ok(DecodedText {
            text: text.into_owned(),
            encoding: "utf-16le".to_string(),
        });
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (text, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return Ok(DecodedText {
            text: text.into_owned(),
            encoding: "utf-16be".to_string(),
        });
    }
    match std::str::from_utf8(&bytes) {
        Ok(text) => Ok(DecodedText {
            text: text.to_string(),
            encoding: "utf-8".to_string(),
        }),
        Err(_) => {
            let (text, _, _) = encoding_rs::GB18030.decode(&bytes);
            Ok(DecodedText {
                text: text.into_owned(),
                encoding: "gb18030".to_string(),
            })
        }
    }
}

pub fn read_text(path: &Path) -> Result<String> {
    Ok(read_text_detected(path)?.text)
}

/// Write through a sibling temp file so a crash never truncates the original.
pub fn write_text(path: &Path, content: &str) -> Result<()> {
    write_text_encoded(path, content, "utf-8")
}

/// 按原编码写回：UTF-8 BOM 保留，GB18030 重新编码。
pub fn write_text_encoded(path: &Path, content: &str, encoding: &str) -> Result<()> {
    let bytes = match encoding {
        "utf-8" => content.as_bytes().to_vec(),
        "utf-8-bom" => {
            let mut out = vec![0xEF, 0xBB, 0xBF];
            out.extend_from_slice(content.as_bytes());
            out
        }
        "gb18030" => encoding_rs::GB18030.encode(content).0.into_owned(),
        "utf-16le" | "utf-16be" => {
            return Err(AppError::new(
                codes::FILE_ENCODING_UNSUPPORTED,
                "UTF-16 write-back is not supported yet",
            ))
        }
        other => {
            return Err(AppError::new(
                codes::FILE_ENCODING_UNKNOWN,
                other.to_string(),
            ))
        }
    };
    let temp = path.with_extension("talc-tmp");
    fs::write(&temp, bytes).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    fs::rename(&temp, path).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))
}

/// 写盘前留一份快照，返回快照 id（新建文件时为 None）。
///
/// 顺序不能反：先读旧内容再覆盖。快照失败不阻塞保存——用户要的是把字存住，
/// 安全网破了不该连带正文一起丢。
pub fn write_text_with_snapshot(root: &Path, path: &Path, content: &str) -> Result<Option<u64>> {
    write_text_with_snapshot_encoded(root, path, content, "utf-8")
}

pub fn write_text_with_snapshot_encoded(
    root: &Path,
    path: &Path,
    content: &str,
    encoding: &str,
) -> Result<Option<u64>> {
    let id = snapshot::save_before_write(root, path).unwrap_or(None);
    write_text_encoded(path, content, encoding)?;
    Ok(id)
}

/// 文件指纹：外部编辑器改过文件之后，这两项必然有一个变。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Stamp {
    /// 修改时间，毫秒时间戳；文件不存在时为 0。
    #[ts(type = "number")]
    pub mtime: u64,
    #[ts(type = "number")]
    pub size: u64,
}

pub fn stamp(path: &Path) -> Result<Stamp> {
    let meta = match fs::metadata(path) {
        Ok(meta) => meta,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Ok(Stamp { mtime: 0, size: 0 })
        }
        Err(err) => return Err(AppError::io(codes::FILE_UNREADABLE, &err)),
    };

    let mtime = meta
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|delta| delta.as_millis() as u64)
        .unwrap_or(0);

    Ok(Stamp {
        mtime,
        size: meta.len(),
    })
}

/// 新建一个文件。父目录不存在就补上；目标已存在则报错，绝不静默覆盖。
pub fn create_note(path: &Path, content: &str) -> Result<()> {
    if path.exists() {
        return Err(AppError::new(
            codes::FILE_EXISTS,
            path.display().to_string(),
        ));
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    }
    write_text(path, content)
}

/// 新建目录（父目录不存在时一并创建）。已存在时报错，让前端能提示重名。
pub fn create_dir(path: &Path) -> Result<()> {
    if path.exists() {
        return Err(AppError::new(
            codes::FILE_EXISTS,
            path.display().to_string(),
        ));
    }
    fs::create_dir_all(path).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))
}

/// 改名或移动。目标已存在时报错，避免覆盖别人的文件。
pub fn rename_path(from: &Path, to: &Path) -> Result<()> {
    if !from.exists() {
        return Err(AppError::new(
            codes::FILE_NOT_FOUND,
            from.display().to_string(),
        ));
    }
    if to.exists() {
        return Err(AppError::new(codes::FILE_EXISTS, to.display().to_string()));
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    }
    fs::rename(from, to).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))
}
