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

/// UTF-16 编码（带 BOM）：LE 写 `FF FE`，BE 写 `FE FF`，与 `read_text_detected` 的识别口径一致。
fn encode_utf16(content: &str, little: bool) -> Vec<u8> {
    let mut out = Vec::with_capacity(2 + content.len() * 2);
    out.extend_from_slice(if little { &[0xFF, 0xFE] } else { &[0xFE, 0xFF] });
    for unit in content.encode_utf16() {
        out.extend_from_slice(&if little {
            unit.to_le_bytes()
        } else {
            unit.to_be_bytes()
        });
    }
    out
}

/// 按原编码写回：UTF-8 BOM 保留，GB18030 重新编码，UTF-16LE/BE 带 BOM 写回。
pub fn write_text_encoded(path: &Path, content: &str, encoding: &str) -> Result<()> {
    let bytes = match encoding {
        "utf-8" => content.as_bytes().to_vec(),
        "utf-8-bom" => {
            let mut out = vec![0xEF, 0xBB, 0xBF];
            out.extend_from_slice(content.as_bytes());
            out
        }
        "gb18030" => encoding_rs::GB18030.encode(content).0.into_owned(),
        "utf-16le" => encode_utf16(content, true),
        "utf-16be" => encode_utf16(content, false),
        other => {
            return Err(AppError::new(
                codes::FILE_ENCODING_UNKNOWN,
                other.to_string(),
            ))
        }
    };
    // 临时文件必须每次唯一：固定 `xxx.talc-tmp` 会被并发自动保存、残留文件
    // 或杀毒软件锁住，导致\"文件写不进去\"反复出现。用进程号 + 单调计数 + 纳秒
    // 生成名字，写完立刻 rename；rename 失败时清掉临时文件，不留垃圾。
    let temp = unique_temp(path);
    if let Err(err) = fs::write(&temp, &bytes) {
        let _ = fs::remove_file(&temp);
        return Err(AppError::io(codes::FILE_UNWRITABLE, &err));
    }
    match fs::rename(&temp, path) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&temp);
            Err(AppError::io(codes::FILE_UNWRITABLE, &err))
        }
    }
}

/// 与正文同目录的唯一临时名。同目录保证 rename 是原子操作（不跨卷）；
/// 名字里带进程号、计数与时间戳，任何两次保存都不会落到同一个文件上。
fn unique_temp(path: &Path) -> std::path::PathBuf {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_nanos())
        .unwrap_or(0);
    let name = format!(
        ".{}.{}-{}-{}.talc-tmp",
        path.file_name()
            .map(|n| n.to_string_lossy())
            .unwrap_or_default(),
        std::process::id(),
        seq,
        stamp
    );
    match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.join(name),
        _ => std::path::PathBuf::from(name),
    }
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
    let id = snapshot::save_before_write(root, path)?;
    write_text_encoded(path, content, encoding)?;
    Ok(id)
}

/// 带乐观并发指纹与可选快照的受保护写回。
///
/// - `expected_mtime` 给出时，磁盘 mtime 与它不一致直接报 `file.changed`，不把外部改动冲掉；
/// - `root` 给出时先留 `.talc/snapshots` 快照（快照失败整条写入中止并报错，不静默丢安全网）；
/// - 返回写盘后的新指纹，调用方不必再跑一次 `file_stamp`。
pub fn write_checked(
    path: &Path,
    root: Option<&Path>,
    content: &str,
    expected_mtime: Option<u64>,
    encoding: &str,
) -> Result<Stamp> {
    if let Some(expected) = expected_mtime {
        let current = stamp(path)?;
        if current.mtime != expected {
            return Err(AppError::new(
                codes::FILE_CHANGED,
                path.display().to_string(),
            ));
        }
    }
    match root {
        Some(base) => {
            write_text_with_snapshot_encoded(base, path, content, encoding)?;
        }
        None => write_text_encoded(path, content, encoding)?,
    }
    stamp(path)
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

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use std::fs;
    use std::path::PathBuf;

    #[test]
    fn temp_files_are_unique_and_colocated() {
        let file = PathBuf::from("vault").join("note.md");
        let first = unique_temp(&file);
        let second = unique_temp(&file);

        assert_ne!(first, second);
        assert_eq!(first.parent(), Some(Path::new("vault")));
        assert!(first
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.ends_with(".talc-tmp")));
    }

    #[test]
    fn write_overwrites_without_leaving_temp_files() {
        let dir = std::env::temp_dir().join(format!("talc-io-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("note.md");

        write_text(&file, "first").unwrap();
        write_text(&file, "second").unwrap();

        assert_eq!(read_text(&file).unwrap(), "second");
        let leftovers: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .filter(|entry| entry.file_name().to_string_lossy().ends_with(".talc-tmp"))
            .collect();
        assert!(leftovers.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn write_checked_rejects_stale_mtime_without_touching_disk() {
        let dir = std::env::temp_dir().join(format!("talc-io-checked-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("a.md");
        fs::write(&file, "external version").unwrap();
        let before = stamp(&file).unwrap();

        // 外部已改过（expected 故意给错 mtime）
        let err = write_checked(
            &file,
            Some(&dir),
            "local overwrite",
            Some(before.mtime.wrapping_add(10_000)),
            "utf-8",
        )
        .unwrap_err();
        assert_eq!(err.code, codes::FILE_CHANGED);
        assert_eq!(fs::read_to_string(&file).unwrap(), "external version");

        // 指纹匹配时可以写入
        let fresh =
            write_checked(&file, Some(&dir), "local ok", Some(before.mtime), "utf-8").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "local ok");
        assert_eq!(stamp(&file).unwrap().mtime, fresh.mtime);
        let snaps = crate::snapshot::list(&dir, &file).unwrap();
        assert_eq!(snaps.len(), 1);
        assert_eq!(snaps[0].size, "external version".len() as u64);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn write_checked_aborts_when_snapshot_cannot_be_saved() {
        let dir = std::env::temp_dir().join(format!("talc-io-snapfail-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join(".talc")).unwrap();
        // 用同名普通文件占住 .talc/snapshots 目录，逼快照落盘失败
        fs::write(dir.join(".talc").join("snapshots"), b"not a dir").unwrap();
        let file = dir.join("a.md");
        fs::write(&file, "original on disk").unwrap();
        let before = stamp(&file).unwrap();

        let err = write_checked(
            &file,
            Some(&dir),
            "should not land",
            Some(before.mtime),
            "utf-8",
        )
        .unwrap_err();
        assert_eq!(err.code, codes::SNAPSHOT_UNWRITABLE);
        assert_eq!(fs::read_to_string(&file).unwrap(), "original on disk");

        let _ = fs::remove_dir_all(&dir);
    }
}
