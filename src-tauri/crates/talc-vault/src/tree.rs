//! 目录树：深度优先、目录在前、跳过构建产物与点目录。

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

const SKIP_DIRS: [&str; 6] = [".git", "node_modules", "dist", "target", ".next", ".cache"];
const SKIP_FILES: [&str; 3] = [".DS_Store", "Thumbs.db", "desktop.ini"];
const MAX_ENTRIES: usize = 5_000;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum NodeKind {
    Dir,
    File,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Node {
    pub name: String,
    pub path: String,
    pub kind: NodeKind,
    pub depth: usize,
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
        return Err(AppError::new(
            codes::VAULT_NOT_FOUND,
            root.display().to_string(),
        ));
    }

    let mut out = Vec::new();
    walk(root, 0, max_depth, &mut out)?;
    Ok(out)
}

fn walk(dir: &Path, depth: usize, max_depth: usize, out: &mut Vec<Node>) -> Result<()> {
    if depth > max_depth || out.len() >= MAX_ENTRIES {
        return Ok(());
    }

    let entries = fs::read_dir(dir).map_err(|err| AppError::io(codes::VAULT_UNREADABLE, &err))?;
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
