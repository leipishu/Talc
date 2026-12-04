//! File tree listing, text IO and backlink scanning.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use talc_core::{AppError, Result};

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

pub fn read_text(path: &Path) -> Result<String> {
    let bytes = fs::read(path).map_err(|err| AppError::io("file.unreadable", &err))?;
    String::from_utf8(bytes).map_err(|_| {
        AppError::new(
            "file.not_utf8",
            "only UTF-8 is supported; transcoding lands with encoding_rs",
        )
    })
}

/// Write through a sibling temp file so a crash never truncates the original.
pub fn write_text(path: &Path, content: &str) -> Result<()> {
    let temp = path.with_extension("talc-tmp");
    fs::write(&temp, content).map_err(|err| AppError::io("file.unwritable", &err))?;
    fs::rename(&temp, path).map_err(|err| AppError::io("file.unwritable", &err))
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
    Ok(target.to_string_lossy().to_string())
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
    fn round_trips_text() {
        let dir = sandbox("io");
        let file = dir.join("c.md");
        write_text(&file, "内容\n").unwrap();
        assert_eq!(read_text(&file).unwrap(), "内容\n");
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
