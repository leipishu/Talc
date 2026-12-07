//! 回收站：删除即移入 `.talc/trash`，带原始路径元数据，可恢复可清空。

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct TrashEntry {
    /// 回收站里的实际路径，恢复/彻底删除时原样传回。
    pub path: String,
    /// 显示名（原来的文件名）。
    pub name: String,
    /// 删除时在库里的相对路径。
    pub original: String,
    /// 删除时间（unix 秒）；老条目没有记录时为 0。
    #[ts(type = "number")]
    pub deleted_at: u64,
    /// 字节数；目录记 0。
    #[ts(type = "number")]
    pub size: u64,
}

/// Where deleted files go: a dot-directory, so `should_skip` keeps it out of the
/// tree and git ignores it once the user adds it to `.gitignore`.
const TRASH_DIR: &str = ".talc/trash";
const TRASH_META: &str = ".meta";

/// 返回移动后的路径。
pub fn trash_path(root: &Path, path: &Path) -> Result<String> {
    if !path.exists() {
        return Err(AppError::new(
            codes::FILE_NOT_FOUND,
            path.display().to_string(),
        ));
    }

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "untitled".to_string());

    let trash = root.join(TRASH_DIR);
    fs::create_dir_all(&trash).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;

    let mut target = trash.join(format!("{stamp}-{name}"));
    let mut bump = 1;
    while target.exists() {
        target = trash.join(format!("{stamp}-{bump}-{name}"));
        bump += 1;
    }

    fs::rename(path, &target).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    let original = path
        .strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/");
    write_meta(&target, &original, stamp);
    Ok(target.to_string_lossy().to_string())
}

/// 回收站条目的元数据：一行原相对路径、一行删除时间。
/// 不用 JSON 是为了不给这个 crate 添 serde_json 依赖——两个字段而已。
fn meta_path(entry: &Path) -> PathBuf {
    let mut name = entry
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    name.push(TRASH_META);
    entry.with_file_name(name)
}

fn write_meta(entry: &Path, original: &str, at: u64) {
    let _ = fs::write(meta_path(entry), format!("{original}\n{at}\n"));
}

fn read_meta(entry: &Path) -> Option<(String, u64)> {
    let text = fs::read_to_string(meta_path(entry)).ok()?;
    let mut lines = text.lines();
    let original = lines.next()?.trim().to_string();
    let at = lines
        .next()
        .and_then(|value| value.trim().parse().ok())
        .unwrap_or(0);
    if original.is_empty() {
        None
    } else {
        Some((original, at))
    }
}

/// `<stamp>-<name>` / `<stamp>-<bump>-<name>` 里把前缀去掉。
fn strip_stamp(name: &str) -> String {
    let mut parts = name.splitn(3, '-');
    let first = parts.next().unwrap_or("");
    if first.chars().all(|c| c.is_ascii_digit()) {
        if let Some(rest) = parts.next() {
            let second_is_num = rest.chars().all(|c| c.is_ascii_digit());
            if second_is_num {
                if let Some(last) = parts.next() {
                    return last.to_string();
                }
            }
            return rest.to_string();
        }
    }
    name.to_string()
}

fn trash_root(root: &Path) -> PathBuf {
    root.join(TRASH_DIR)
}

/// 只认回收站目录里的条目，避免前端传一个任意路径把别处的东西删了。
fn ensure_in_trash(root: &Path, entry: &Path) -> Result<()> {
    let trash = trash_root(root);
    if !entry.starts_with(&trash) {
        return Err(AppError::new(
            codes::FILE_OUTSIDE_TRASH,
            entry.display().to_string(),
        ));
    }
    Ok(())
}

/// 列回收站：新的在前。老条目没有元数据，就把文件名里的时间戳前缀剥掉当名字。
pub fn list_trash(root: &Path) -> Result<Vec<TrashEntry>> {
    let trash = trash_root(root);
    if !trash.is_dir() {
        return Ok(Vec::new());
    }

    let mut out = Vec::new();
    for entry in fs::read_dir(&trash)
        .map_err(|err| AppError::io(codes::VAULT_UNREADABLE, &err))?
        .flatten()
    {
        let path = entry.path();
        let raw = entry.file_name().to_string_lossy().to_string();
        if raw.ends_with(TRASH_META) {
            continue;
        }

        let (original, deleted_at) = read_meta(&path).unwrap_or_else(|| (raw.clone(), 0));
        let name = original
            .rsplit('/')
            .next()
            .map(str::to_string)
            .unwrap_or_else(|| strip_stamp(&raw));
        let size = if path.is_file() {
            fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0)
        } else {
            0
        };

        out.push(TrashEntry {
            path: path.to_string_lossy().to_string(),
            name,
            original,
            deleted_at,
            size,
        });
    }

    out.sort_by(|a, b| {
        b.deleted_at
            .cmp(&a.deleted_at)
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(out)
}

/// 恢复到原相对路径；原位被占就加序号，绝不覆盖。
pub fn restore_trash(root: &Path, entry: &Path) -> Result<String> {
    ensure_in_trash(root, entry)?;
    if !entry.exists() {
        return Err(AppError::new(
            codes::FILE_NOT_FOUND,
            entry.display().to_string(),
        ));
    }

    let (original, _) = read_meta(entry).unwrap_or_else(|| {
        let raw = entry
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        (strip_stamp(&raw), 0)
    });

    let mut target = root.join(&original);
    if target.exists() {
        target = unique_path(&target);
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    }

    fs::rename(entry, &target).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
    let _ = fs::remove_file(meta_path(entry));
    Ok(target.to_string_lossy().to_string())
}

/// 彻底删除一条（文件或目录）。
pub fn purge_trash(root: &Path, entry: &Path) -> Result<()> {
    ensure_in_trash(root, entry)?;
    if !entry.exists() {
        return Ok(());
    }
    remove_any(entry)?;
    let _ = fs::remove_file(meta_path(entry));
    Ok(())
}

/// 清空回收站。
pub fn empty_trash(root: &Path) -> Result<()> {
    for item in list_trash(root)? {
        purge_trash(root, Path::new(&item.path))?;
    }
    Ok(())
}

fn remove_any(path: &Path) -> Result<()> {
    let result = if path.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    };
    result.map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))
}

/// `a.md` 被占用时找 `a 2.md`、`a 3.md`…
fn unique_path(path: &Path) -> PathBuf {
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = path.extension().map(|s| s.to_string_lossy().to_string());
    for index in 2..100 {
        let name = match &ext {
            Some(ext) => format!("{stem} {index}.{ext}"),
            None => format!("{stem} {index}"),
        };
        let candidate = path.with_file_name(name);
        if !candidate.exists() {
            return candidate;
        }
    }
    path.to_path_buf()
}
