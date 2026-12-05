//! File tree listing, text IO and backlink scanning.

mod snapshot;

pub use snapshot::{list as list_snapshots, read as read_snapshot, Snapshot};

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use talc_core::{AppError, Result};

mod obsidian;
pub use obsidian::{probe_obsidian, ObsidianProfile};

const SKIP_DIRS: [&str; 6] = [".git", "node_modules", "dist", "target", ".next", ".cache"];
const SKIP_FILES: [&str; 3] = [".DS_Store", "Thumbs.db", "desktop.ini"];
const MAX_ENTRIES: usize = 5_000;
const MAX_SCAN_BYTES: u64 = 1024 * 1024;
const MAX_BACKLINKS: usize = 100;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum NodeKind {
    Dir,
    File,
}

#[derive(Debug, Clone, Serialize)]
pub struct Node {
    pub name: String,
    pub path: String,
    pub kind: NodeKind,
    pub depth: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct Backlink {
    /// Path relative to the vault root, with `/` separators.
    pub path: String,
    /// 1-based line number.
    pub line: usize,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashEntry {
    /// 回收站里的实际路径，恢复/彻底删除时原样传回。
    pub path: String,
    /// 显示名（原来的文件名）。
    pub name: String,
    /// 删除时在库里的相对路径。
    pub original: String,
    /// 删除时间（unix 秒）；老条目没有记录时为 0。
    pub deleted_at: u64,
    /// 字节数；目录记 0。
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Hit {
    /// Path relative to the vault root, with `/` separators.
    pub path: String,
    /// 1-based line number.
    pub line: usize,
    pub text: String,
}

/// Where deleted files go: a dot-directory, so `should_skip` keeps it out of the
/// tree and git ignores it once the user adds it to `.gitignore`.
const TRASH_DIR: &str = ".talc/trash";
const CONFLICT_DIR: &str = ".talc/conflicts";
const ASSET_DIR: &str = "assets";
const TRASH_META: &str = ".meta";
const MAX_HITS: usize = 200;

fn should_skip(name: &str, kind: NodeKind) -> bool {
    match kind {
        NodeKind::Dir => SKIP_DIRS.contains(&name) || name.starts_with('.'),
        NodeKind::File => SKIP_FILES.contains(&name),
    }
}

/// Depth-first listing, directories before files, both case-insensitive.
pub fn list_tree(root: &Path, max_depth: usize) -> Result<Vec<Node>> {
    if !root.is_dir() {
        return Err(AppError::new("vault.not_found", root.display().to_string()));
    }

    let mut out = Vec::new();
    walk(root, 0, max_depth, &mut out)?;
    Ok(out)
}

fn walk(dir: &Path, depth: usize, max_depth: usize, out: &mut Vec<Node>) -> Result<()> {
    if depth > max_depth || out.len() >= MAX_ENTRIES {
        return Ok(());
    }

    let entries = fs::read_dir(dir).map_err(|err| AppError::io("vault.unreadable", &err))?;
    // (类型, 原名, 小写排序键, 路径)。`entry.file_type()` 用的是目录枚举时
    // 已经拿到的数据，不再对每个条目单独 stat 一次——600 个文件就是 600 次
    // 系统调用，在 Windows 上是这条路径一半的开销。
    let mut children: Vec<(NodeKind, String, String, PathBuf)> = Vec::new();

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let kind = match entry.file_type() {
            Ok(kind) if kind.is_dir() => NodeKind::Dir,
            _ => NodeKind::File,
        };
        if !should_skip(&name, kind) {
            let lower = name.to_lowercase();
            children.push((kind, name, lower, entry.path()));
        }
    }

    children.sort_by(|a, b| match (a.0, b.0) {
        (NodeKind::Dir, NodeKind::File) => std::cmp::Ordering::Less,
        (NodeKind::File, NodeKind::Dir) => std::cmp::Ordering::Greater,
        _ => a.2.cmp(&b.2),
    });

    for (kind, name, _, path) in children {
        out.push(Node {
            name,
            path: path.to_string_lossy().to_string(),
            kind,
            depth,
        });
        if kind == NodeKind::Dir {
            walk(&path, depth + 1, max_depth, out)?;
        }
    }

    Ok(())
}

/// 读文本。
///
/// "文件不存在"必须单独报 `file.not_found`：调用方（今日日记、从模板新建）
/// 靠这个码决定"没就建一个"。全都报 `file.unreadable` 的话，空库第一次点
/// 今日日记会变成一个错误弹窗，而不是把日记建出来。
#[derive(Debug, Clone, Serialize)]
pub struct DecodedText {
    pub text: String,
    /// "utf-8" | "utf-8-bom" | "gb18030" | "utf-16le" | "utf-16be"
    pub encoding: String,
}

/// 读文本并识别编码：BOM → UTF-8 → GB18030。GB18030 是超集，
/// 非法 UTF-8 一律按它解，避免中文笔记直接打不开。
pub fn read_text_detected(path: &Path) -> Result<DecodedText> {
    let bytes = fs::read(path).map_err(|err| match err.kind() {
        std::io::ErrorKind::NotFound => AppError::new("file.not_found", path.display().to_string()),
        _ => AppError::io("file.unreadable", &err),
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
                "file.encoding_unsupported",
                "UTF-16 write-back is not supported yet",
            ))
        }
        other => return Err(AppError::new("file.encoding_unknown", other.to_string())),
    };
    let temp = path.with_extension("talc-tmp");
    fs::write(&temp, bytes).map_err(|err| AppError::io("file.unwritable", &err))?;
    fs::rename(&temp, path).map_err(|err| AppError::io("file.unwritable", &err))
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
#[derive(Debug, Clone, Serialize)]
pub struct Stamp {
    /// 修改时间，毫秒时间戳；文件不存在时为 0。
    pub mtime: u64,
    pub size: u64,
}

pub fn stamp(path: &Path) -> Result<Stamp> {
    let meta = match fs::metadata(path) {
        Ok(meta) => meta,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Ok(Stamp { mtime: 0, size: 0 })
        }
        Err(err) => return Err(AppError::io("file.unreadable", &err)),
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

/// Find every `[[target` reference under `root`.
///
/// A linear scan is enough here: vaults are thousands of files at most, and the
/// scan only runs when the panel is opened. An index becomes worthwhile once we
/// need live updates while typing.
pub fn find_backlinks(root: &Path, target: &str) -> Result<Vec<Backlink>> {
    let needle = target.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }

    let mut out = Vec::new();
    let nodes = list_tree(root, 8)?;
    // 探针只造一次：原来在每行循环里 format!，等于给全文每一行都分配一个字符串
    let probe = format!("[[{needle}");

    for node in nodes {
        if out.len() >= MAX_BACKLINKS {
            break;
        }
        if node.kind != NodeKind::File || !node.name.ends_with(".md") {
            continue;
        }

        let path = PathBuf::from(&node.path);
        let Ok(meta) = path.metadata() else { continue };
        if meta.len() > MAX_SCAN_BYTES {
            continue;
        }
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };

        let relative = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");

        for (index, line) in content.lines().enumerate() {
            if out.len() >= MAX_BACKLINKS {
                break;
            }
            // 正文里绝大多数行没有 `[[`，先做一次零分配的字符判断，
            // 省掉每行一次 to_lowercase 分配
            if !line.contains('[') {
                continue;
            }
            if line.to_lowercase().contains(&probe) {
                out.push(Backlink {
                    path: relative.clone(),
                    line: index + 1,
                    text: line.trim().to_string(),
                });
            }
        }
    }

    Ok(out)
}

/// 新建一个文件。父目录不存在就补上；目标已存在则报错，绝不静默覆盖。
pub fn create_note(path: &Path, content: &str) -> Result<()> {
    if path.exists() {
        return Err(AppError::new("file.exists", path.display().to_string()));
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| AppError::io("file.unwritable", &err))?;
    }
    write_text(path, content)
}

/// 新建目录（父目录不存在时一并创建）。已存在时报错，让前端能提示重名。
pub fn create_dir(path: &Path) -> Result<()> {
    if path.exists() {
        return Err(AppError::new("file.exists", path.display().to_string()));
    }
    fs::create_dir_all(path).map_err(|err| AppError::io("file.unwritable", &err))
}

/// 改名或移动。目标已存在时报错，避免覆盖别人的文件。
pub fn rename_path(from: &Path, to: &Path) -> Result<()> {
    if !from.exists() {
        return Err(AppError::new("file.not_found", from.display().to_string()));
    }
    if to.exists() {
        return Err(AppError::new("file.exists", to.display().to_string()));
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|err| AppError::io("file.unwritable", &err))?;
    }
    fs::rename(from, to).map_err(|err| AppError::io("file.unwritable", &err))
}

/// 删除 = 移进 `<root>/.talc/trash/`。不真删，误点还能捞回来。
/// 返回移动后的路径。
pub fn trash_path(root: &Path, path: &Path) -> Result<String> {
    if !path.exists() {
        return Err(AppError::new("file.not_found", path.display().to_string()));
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
    fs::create_dir_all(&trash).map_err(|err| AppError::io("file.unwritable", &err))?;

    let mut target = trash.join(format!("{stamp}-{name}"));
    let mut bump = 1;
    while target.exists() {
        target = trash.join(format!("{stamp}-{bump}-{name}"));
        bump += 1;
    }

    fs::rename(path, &target).map_err(|err| AppError::io("file.unwritable", &err))?;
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
            "file.outside_trash",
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
        .map_err(|err| AppError::io("vault.unreadable", &err))?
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
        return Err(AppError::new("file.not_found", entry.display().to_string()));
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
        fs::create_dir_all(parent).map_err(|err| AppError::io("file.unwritable", &err))?;
    }

    fs::rename(entry, &target).map_err(|err| AppError::io("file.unwritable", &err))?;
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
    result.map_err(|err| AppError::io("file.unwritable", &err))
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

/// 全文搜索：大小写不敏感的子串匹配，只扫 markdown，跳过超大文件。
/// 目录树与反链用的是同一套 skip 规则，所以结果里不会混进 node_modules。
pub fn search_text(root: &Path, query: &str, limit: usize) -> Result<Vec<Hit>> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }
    let cap = limit.clamp(1, MAX_HITS);

    let mut out = Vec::new();
    for node in list_tree(root, 8)? {
        if out.len() >= cap {
            break;
        }
        if node.kind != NodeKind::File || !node.name.ends_with(".md") {
            continue;
        }

        let path = PathBuf::from(&node.path);
        let Ok(meta) = path.metadata() else { continue };
        if meta.len() > MAX_SCAN_BYTES {
            continue;
        }
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };

        let relative = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");

        // 整篇只小写一次再按行比对：原来是每行一次 to_lowercase 分配，
        // 一篇长文就是几千次分配。两个视图的行数一致，zip 起来行号不会错。
        let lowered = content.to_lowercase();
        for (index, (line, lower)) in content.lines().zip(lowered.lines()).enumerate() {
            if out.len() >= cap {
                break;
            }
            if lower.contains(&needle) {
                out.push(Hit {
                    path: relative.clone(),
                    line: index + 1,
                    text: line.trim().to_string(),
                });
            }
        }
    }

    Ok(out)
}

/// 用户给的目标目录只能是库内相对路径：绝对路径、盘符、`..` 都拒绝。
fn safe_relative(input: &str) -> Result<PathBuf> {
    let path = Path::new(input.trim());
    if input.trim().is_empty() || path.is_absolute() {
        return Err(AppError::new("path.outside", input.to_string()));
    }
    if path.components().any(|part| {
        matches!(
            part,
            std::path::Component::ParentDir
                | std::path::Component::RootDir
                | std::path::Component::Prefix(_)
        )
    }) {
        return Err(AppError::new("path.outside", input.to_string()));
    }
    Ok(path.to_path_buf())
}

/// 落一张附件（粘贴/拖入的图片）。`base64` 可以带 `data:` 前缀。
/// 返回相对库根的路径，正文里直接写成 `![[assets/xxx.png]]`。
pub fn save_attachment(root: &Path, name: &str, base64: &str, dir: Option<&str>) -> Result<String> {
    let bytes = decode_base64(base64)?;
    if bytes.is_empty() {
        return Err(AppError::new("file.empty", name.to_string()));
    }

    let relative = safe_relative(dir.unwrap_or(ASSET_DIR))?;
    let dir = root.join(&relative);
    fs::create_dir_all(&dir).map_err(|err| AppError::io("file.unwritable", &err))?;

    let safe = sanitize_name(name);
    let mut target = dir.join(&safe);
    let mut bump = 2;
    while target.exists() {
        target = dir.join(numbered(&safe, bump));
        bump += 1;
    }

    fs::write(&target, &bytes).map_err(|err| AppError::io("file.unwritable", &err))?;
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
    fs::create_dir_all(&dir).map_err(|err| AppError::io("file.unwritable", &err))?;

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let safe = sanitize_name(name);
    let file = format!("{stamp}-{safe}");
    write_text(&dir.join(&file), content)?;
    Ok(format!("{CONFLICT_DIR}/{file}"))
}

/// 把全库里 `[[旧名]]` / `[[旧名|别名]]` / `[[旧名#标题]]` 改成新名。
/// 返回被改动的文件（相对库根的路径）。没有索引时就是一次全量扫描——
/// 一万篇的库会慢，但改名是低频操作，正确比快重要。
pub fn rewrite_links(root: &Path, from: &str, to: &str) -> Result<Vec<String>> {
    let mut changed = Vec::new();
    rewrite_walk(root, root, from, to, &mut changed)?;
    Ok(changed)
}

fn rewrite_walk(
    root: &Path,
    dir: &Path,
    from: &str,
    to: &str,
    changed: &mut Vec<String>,
) -> Result<()> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return Ok(()),
    };

    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let kind = if path.is_dir() {
            NodeKind::Dir
        } else {
            NodeKind::File
        };
        if should_skip(&name, kind) || name.starts_with('.') {
            continue;
        }

        if kind == NodeKind::Dir {
            rewrite_walk(root, &path, from, to, changed)?;
            continue;
        }

        let is_markdown = matches!(
            path.extension().and_then(|e| e.to_str()),
            Some("md") | Some("markdown") | Some("mdx")
        );
        if !is_markdown {
            continue;
        }

        let Ok(text) = read_text(&path) else { continue };
        let (next, hits) = replace_links(&text, from, to);
        if hits == 0 {
            continue;
        }

        write_text(&path, &next)?;
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        changed.push(rel);
    }

    Ok(())
}

/// `[[from]]`、`[[from|别名]]`、`[[from#标题]]` 三种写法一起换。
fn replace_links(text: &str, from: &str, to: &str) -> (String, usize) {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut hits = 0;

    while let Some(start) = rest.find("[[") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        let Some(end) = after.find("]]") else {
            out.push_str(&rest[start..]);
            return (out, hits);
        };

        let inner = &after[..end];
        let split = inner.find(['|', '#']);
        let target = match split {
            Some(at) => &inner[..at],
            None => inner,
        };

        if target.trim() == from {
            out.push_str("[[");
            out.push_str(to);
            if let Some(at) = split {
                out.push_str(&inner[at..]);
            }
            out.push_str("]]");
            hits += 1;
        } else {
            out.push_str(&rest[start..start + 2 + end + 2]);
        }
        rest = &after[end + 2..];
    }

    out.push_str(rest);
    (out, hits)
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
fn decode_base64(input: &str) -> Result<Vec<u8>> {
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
            _ => return Err(AppError::new("file.bad_base64", (byte as char).to_string())),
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

/// 今日日记：`<root>/<date>.md`。没有就用标题起一份，有就原样返回。
pub fn ensure_daily(root: &Path, date: &str) -> Result<String> {
    let name = format!("{date}.md");
    let path = root.join(&name);
    if !path.exists() {
        create_note(&path, &format!("# {date}\n\n"))?;
    }
    Ok(path.to_string_lossy().to_string())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-vault-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("posts")).unwrap();
        fs::create_dir_all(dir.join("node_modules")).unwrap();
        fs::write(dir.join("posts/a.md"), "# a\n").unwrap();
        fs::write(dir.join("b.md"), "# b\n").unwrap();
        dir
    }

    #[test]
    fn lists_dirs_first_and_skips_noise() {
        let dir = sandbox("tree");
        let nodes = list_tree(&dir, 3).unwrap();
        let names: Vec<&str> = nodes.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, vec!["posts", "a.md", "b.md"]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn roundtrips_gb18030_and_bom() {
        let dir = sandbox("encoding");
        let gb = dir.join("gb.md");
        let (bytes, _, _) = encoding_rs::GB18030.encode("# 中文标题\n");
        fs::write(&gb, &bytes).unwrap();
        let decoded = read_text_detected(&gb).unwrap();
        assert_eq!(decoded.encoding, "gb18030");
        assert_eq!(decoded.text, "# 中文标题\n");

        write_text_encoded(&gb, "# 修改后的中文\n", "gb18030").unwrap();
        let raw = fs::read(&gb).unwrap();
        let (text, _, _) = encoding_rs::GB18030.decode(&raw);
        assert_eq!(text, "# 修改后的中文\n");

        let bom = dir.join("bom.md");
        write_text_encoded(&bom, "hello\n", "utf-8-bom").unwrap();
        assert!(fs::read(&bom).unwrap().starts_with(&[0xEF, 0xBB, 0xBF]));
        let decoded = read_text_detected(&bom).unwrap();
        assert_eq!(decoded.encoding, "utf-8-bom");
        assert_eq!(decoded.text, "hello\n");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn round_trips_text() {
        let dir = sandbox("io");
        let file = dir.join("c.md");
        write_text(&file, "内容\n").unwrap();
        assert_eq!(read_text(&file).unwrap(), "内容\n");
        let _ = fs::remove_dir_all(&dir);
    }

    /// "没就建一个"的调用方靠这个码分支：缺文件必须报 not_found，
    /// 不能和"读不了"混成同一个错误。
    #[test]
    fn missing_file_is_not_found() {
        let dir = sandbox("missing");
        let error = read_text(&dir.join("还没建.md")).unwrap_err();
        assert_eq!(error.code, "file.not_found");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reports_missing_root() {
        let missing = std::env::temp_dir().join("talc-does-not-exist");
        assert_eq!(list_tree(&missing, 2).unwrap_err().code, "vault.not_found");
    }

    #[test]
    fn finds_wikilink_references() {
        let dir = sandbox("links");
        fs::write(
            dir.join("posts/note.md"),
            "# note\n\n参见 [[目标]] 与 [[目标|别名]]。\n无关一行\n",
        )
        .unwrap();
        fs::write(dir.join("other.md"), "没有链接\n").unwrap();

        let found = find_backlinks(&dir, "目标").unwrap();
        // One entry per line, even when a line links twice.
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].path, "posts/note.md");
        assert_eq!(found[0].line, 3);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ignores_empty_target() {
        let dir = sandbox("empty-target");
        assert!(find_backlinks(&dir, "   ").unwrap().is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_to_overwrite_on_create() {
        let dir = sandbox("create");
        create_note(&dir.join("new.md"), "内容\n").unwrap();
        assert_eq!(read_text(&dir.join("new.md")).unwrap(), "内容\n");
        assert_eq!(
            create_note(&dir.join("new.md"), "覆盖\n").unwrap_err().code,
            "file.exists"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn creates_missing_parent_dirs() {
        let dir = sandbox("mkdir");
        create_note(&dir.join("deep/nested/n.md"), "x\n").unwrap();
        assert!(dir.join("deep/nested/n.md").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn renames_and_guards_target() {
        let dir = sandbox("rename");
        fs::write(dir.join("a.md"), "a\n").unwrap();
        fs::write(dir.join("b.md"), "b\n").unwrap();

        rename_path(&dir.join("a.md"), &dir.join("c.md")).unwrap();
        assert!(!dir.join("a.md").exists());
        assert_eq!(read_text(&dir.join("c.md")).unwrap(), "a\n");

        assert_eq!(
            rename_path(&dir.join("c.md"), &dir.join("b.md"))
                .unwrap_err()
                .code,
            "file.exists"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn trash_moves_instead_of_deleting() {
        let dir = sandbox("trash");
        let file = dir.join("b.md");
        let moved = trash_path(&dir, &file).unwrap();

        assert!(!file.exists());
        assert!(Path::new(&moved).exists());
        assert_eq!(read_text(Path::new(&moved)).unwrap(), "# b\n");
        // 回收站是点目录，不该出现在树里
        let names: Vec<String> = list_tree(&dir, 3)
            .unwrap()
            .into_iter()
            .map(|n| n.name)
            .collect();
        assert!(!names.iter().any(|n| n == ".talc"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn searches_body_text_with_line_numbers() {
        let dir = sandbox("search");
        fs::write(dir.join("b.md"), "# b\n\n这里提到 Talc 一次\n无关\n").unwrap();

        let hits = search_text(&dir, "talc", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].path, "b.md");
        assert_eq!(hits[0].line, 3);
        assert!(search_text(&dir, "  ", 10).unwrap().is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn trash_keeps_original_path_and_restores() {
        let dir = sandbox("trash-roundtrip");
        let file = dir.join("posts/keep.md");
        fs::write(&file, "别丢\n").unwrap();

        let entry = trash_path(&dir, &file).unwrap();
        assert!(!file.exists());

        let listed = list_trash(&dir).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].name, "keep.md");
        assert_eq!(listed[0].original, "posts/keep.md");
        assert_eq!(listed[0].size, "别丢\n".len() as u64);

        restore_trash(&dir, Path::new(&entry)).unwrap();
        assert_eq!(read_text(&file).unwrap(), "别丢\n");
        assert!(list_trash(&dir).unwrap().is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn restore_does_not_overwrite() {
        let dir = sandbox("trash-collision");
        let file = dir.join("b.md");
        fs::write(&file, "新内容\n").unwrap();
        let entry = trash_path(&dir, &file).unwrap();

        fs::write(&file, "后来的\n").unwrap();
        let restored = restore_trash(&dir, Path::new(&entry)).unwrap();

        assert_eq!(read_text(&file).unwrap(), "后来的\n");
        assert_eq!(read_text(Path::new(&restored)).unwrap(), "新内容\n");
        assert_eq!(Path::new(&restored).file_name().unwrap(), "b 2.md");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn purge_and_empty_clear_the_bin() {
        let dir = sandbox("trash-purge");
        let one = trash_path(&dir, &dir.join("b.md")).unwrap();
        let two = trash_path(&dir, &dir.join("posts/a.md")).unwrap();
        assert_eq!(list_trash(&dir).unwrap().len(), 2);

        purge_trash(&dir, Path::new(&one)).unwrap();
        assert_eq!(list_trash(&dir).unwrap().len(), 1);

        empty_trash(&dir).unwrap();
        assert!(list_trash(&dir).unwrap().is_empty());
        assert!(!Path::new(&two).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_paths_outside_the_bin() {
        let dir = sandbox("trash-guard");
        let outside = dir.join("b.md");
        let err = purge_trash(&dir, &outside).unwrap_err();
        assert_eq!(err.code, "file.outside_trash");
        assert!(outside.exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rewrites_every_wikilink_form() {
        let dir = sandbox("links-rewrite");
        fs::write(
            dir.join("posts/a.md"),
            "见 [[旧名]] 与 [[旧名|别名]] 与 [[旧名#小节]]，还有 [[别的]]。\n",
        )
        .unwrap();
        fs::write(dir.join("b.md"), "没有链接\n").unwrap();

        let changed = rewrite_links(&dir, "旧名", "新名").unwrap();
        assert_eq!(changed, vec!["posts/a.md"]);
        assert_eq!(
            read_text(&dir.join("posts/a.md")).unwrap(),
            "见 [[新名]] 与 [[新名|别名]] 与 [[新名#小节]]，还有 [[别的]]。\n"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn decodes_base64_payloads() {
        assert_eq!(decode_base64("aGVsbG8=").unwrap(), b"hello");
        assert_eq!(
            decode_base64("data:image/png;base64,aGVsbG8=").unwrap(),
            b"hello"
        );
        assert_eq!(decode_base64("aGVs\nbG8=").unwrap(), b"hello");
        assert!(decode_base64("!!!!").is_err());
    }

    #[test]
    fn saves_attachments_without_overwriting() {
        let dir = sandbox("attach");
        let first = save_attachment(&dir, "shot.png", "aGVsbG8=", None).unwrap();
        let second = save_attachment(&dir, "shot.png", "aGVsbG8=", None).unwrap();

        assert_eq!(first, "assets/shot.png");
        assert_eq!(second, "assets/shot 2.png");
        assert_eq!(read_text(&dir.join(&first)).unwrap(), "hello");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn honors_custom_attachment_dir() {
        let dir = sandbox("attach-custom");
        let rel = save_attachment(&dir, "a.png", "aGVsbG8=", Some("files/images")).unwrap();
        assert!(rel.replace('\\', "/").starts_with("files/images/"));
        assert_eq!(read_text(&dir.join(&rel)).unwrap(), "hello");
        assert_eq!(
            save_attachment(&dir, "b.png", "aGVsbG8=", Some("../escape"))
                .unwrap_err()
                .code,
            "path.outside"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_a_conflict_copy() {
        let dir = sandbox("conflict");
        let rel = write_conflict(&dir, "a.md", "磁盘上的版本\n").unwrap();
        assert!(rel.starts_with(".talc/conflicts/"));
        assert_eq!(read_text(&dir.join(&rel)).unwrap(), "磁盘上的版本\n");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn daily_is_created_once() {
        let dir = sandbox("daily");
        let path = ensure_daily(&dir, "2026-12-01").unwrap();
        assert_eq!(read_text(Path::new(&path)).unwrap(), "# 2026-12-01\n\n");

        fs::write(Path::new(&path), "改过了\n").unwrap();
        let again = ensure_daily(&dir, "2026-12-01").unwrap();
        assert_eq!(again, path);
        assert_eq!(read_text(Path::new(&again)).unwrap(), "改过了\n");
        let _ = fs::remove_dir_all(&dir);
    }
}
