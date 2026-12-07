//! 内存索引：构建、增量更新、查询入口。
//!
//! 边界（ADR-0008）：遍历、读盘、解析、跨文件聚合都在这里；前端只拿结果。
//! 索引是缓存不是真相：任何不一致都以磁盘为准，重建成本可接受。
//!
//! 文件按职责拆开：`build` 全量建、`update` 增量与对账、`query` 查询、
//! `graph` 图谱与标签、`persist` 缓存读写。`Index` 的字段仍然私有，
//! 子模块直接读写——拆的是文件，不是抽象边界。

mod build;
mod graph;
mod persist;
mod query;
mod update;

#[cfg(test)]
mod tests;

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

use crate::model::{Heading, IndexState, IndexStatus, NoteMeta};
use crate::resolve::{self, Lookups};

/// 一次目录遍历的结果。`markdown` 决定要不要解析，附件只进文件名表。
struct Source {
    rel: String,
    mtime: u64,
    size: u64,
    markdown: bool,
}

struct Entry {
    meta: NoteMeta,
    text: String,
}

/// 反链的内部形态：正文按需去来源笔记里取，索引本身不重复存一份。
#[derive(Clone)]
struct Backref {
    source: String,
    line: usize,
    embed: bool,
}

pub struct Index {
    root: PathBuf,
    rev: u64,
    built_at: u64,
    notes: BTreeMap<String, Entry>,
    /// 库内全部文件（含附件），只用于 `![[图.png]]` 这类解析
    files: Vec<String>,
    by_path: HashMap<String, String>,
    by_name: HashMap<String, Vec<String>>,
    by_alias: HashMap<String, Vec<String>>,
    by_file: HashMap<String, Vec<String>>,
    backlinks: HashMap<String, Vec<Backref>>,
    tags: BTreeMap<String, Vec<String>>,
}

impl Index {
    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn rev(&self) -> u64 {
        self.rev
    }

    pub fn built_at(&self) -> u64 {
        self.built_at
    }

    pub fn note_count(&self) -> usize {
        self.notes.len()
    }

    pub fn link_count(&self) -> usize {
        self.notes
            .values()
            .map(|entry| entry.meta.links.len())
            .sum()
    }

    pub fn status(&self, state: IndexState) -> IndexStatus {
        IndexStatus {
            state,
            rev: self.rev,
            notes: self.note_count(),
            links: self.link_count(),
            root: Some(self.root.to_string_lossy().to_string()),
            built_at: self.built_at,
        }
    }

    pub fn text(&self, path: &str) -> Option<&str> {
        self.notes.get(path).map(|entry| entry.text.as_str())
    }

    pub fn headings(&self, path: &str) -> Vec<Heading> {
        self.notes
            .get(path)
            .map(|entry| entry.meta.headings.clone())
            .unwrap_or_default()
    }

    fn lookups(&self) -> Lookups<'_> {
        Lookups {
            by_path: &self.by_path,
            by_name: &self.by_name,
            by_alias: &self.by_alias,
            by_file: &self.by_file,
        }
    }

    pub fn resolve(&self, from: &str, target: &str) -> Option<String> {
        resolve::resolve(&self.lookups(), from, target)
    }
}

pub fn line_text(text: &str, line: usize) -> String {
    text.lines()
        .nth(line.saturating_sub(1))
        .unwrap_or("")
        .trim()
        .to_string()
}

pub fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|delta| delta.as_secs())
        .unwrap_or(0)
}
