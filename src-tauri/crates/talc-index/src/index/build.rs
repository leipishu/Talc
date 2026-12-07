//! 全量构建：遍历目录、并行解析、组装初始索引。
//!
//! 走盘只在构建、对账与单篇增量时发生；查询路径一律查表。

use std::path::Path;

use rayon::prelude::*;
use talc_core::{codes, AppError, Result};

use crate::model::NoteMeta;
use crate::parse;

use super::{now_secs, Entry, Index, Source};

const SKIP_DIRS: [&str; 7] = [
    ".git",
    "node_modules",
    "dist",
    "target",
    ".next",
    ".cache",
    ".talc",
];
const MAX_FILE_BYTES: u64 = 1024 * 1024;

fn mtime_of(path: &Path) -> u64 {
    std::fs::metadata(path)
        .ok()
        .and_then(|meta| meta.modified().ok())
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|delta| delta.as_millis() as u64)
        .unwrap_or(0)
}

fn rel_of(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<Source>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || SKIP_DIRS.contains(&name.as_str()) {
            continue;
        }
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            walk(root, &path, out);
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.len() > MAX_FILE_BYTES {
            continue;
        }
        let rel = rel_of(root, &path);
        out.push(Source {
            markdown: parse::is_markdown(&rel),
            rel,
            mtime: mtime_of(&path),
            size: meta.len(),
        });
    }
}

pub(super) fn collect(root: &Path) -> Result<Vec<Source>> {
    if !root.is_dir() {
        return Err(AppError::new(
            codes::VAULT_NOT_FOUND,
            root.display().to_string(),
        ));
    }
    let mut out = Vec::new();
    walk(root, root, &mut out);
    out.sort_by(|a, b| a.rel.cmp(&b.rel));
    Ok(out)
}

pub(super) fn read_note(root: &Path, source: &Source) -> Option<(NoteMeta, String)> {
    let path = root.join(&source.rel);
    let text = talc_vault::read_text(&path).ok()?;
    let meta = parse::parse(&source.rel, &text, source.mtime, source.size);
    Some((meta, text))
}

impl Index {
    pub fn build(root: &Path) -> Result<Index> {
        let sources = collect(root)?;
        let notes: Vec<(NoteMeta, String)> = sources
            .par_iter()
            .filter(|source| source.markdown)
            .filter_map(|source| read_note(root, source))
            .collect();
        let files = sources.iter().map(|source| source.rel.clone()).collect();
        Ok(Self::from_parts(root, notes, files))
    }

    pub fn from_parts(root: &Path, notes: Vec<(NoteMeta, String)>, files: Vec<String>) -> Index {
        Index::from_cache(root, notes, files, 1, now_secs())
    }

    pub(super) fn read_entry(&self, root: &Path, rel: &str) -> Option<Entry> {
        let abs = root.join(rel);
        let text = talc_vault::read_text(&abs).ok()?;
        let stamp = talc_vault::stamp(&abs).ok()?;
        let meta = parse::parse(rel, &text, stamp.mtime, stamp.size);
        Some(Entry { meta, text })
    }
}
