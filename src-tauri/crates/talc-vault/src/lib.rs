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
    let mut children: Vec<(NodeKind, String, PathBuf)> = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let kind = if path.is_dir() {
            NodeKind::Dir
        } else {
            NodeKind::File
        };
        if !should_skip(&name, kind) {
            children.push((kind, name, path));
        }
    }

    children.sort_by(|a, b| match (a.0, b.0) {
        (NodeKind::Dir, NodeKind::File) => std::cmp::Ordering::Less,
        (NodeKind::File, NodeKind::Dir) => std::cmp::Ordering::Greater,
        _ => a.1.to_lowercase().cmp(&b.1.to_lowercase()),
    });

    for (kind, name, path) in children {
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
            let lower = line.to_lowercase();
            if lower.contains(&format!("[[{needle}")) {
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
}
