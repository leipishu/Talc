//! 内存索引：构建、增量更新、查询入口。
//!
//! 边界（ADR-0008）：遍历、读盘、解析、跨文件聚合都在这里；前端只拿结果。
//! 索引是缓存不是真相：任何不一致都以磁盘为准，重建成本可接受。

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};

use rayon::prelude::*;
use talc_core::{AppError, Result};

use crate::model::{
    BacklinkRef, GraphData, GraphEdge, GraphNode, GraphQuery, Heading, IndexStatus, LinkInfo,
    NoteBrief, NoteMeta, OutgoingRef, RenameReport, ReplaceReport, SearchResult, TagNode,
};
use crate::parse;
use crate::resolve::{self, Lookups};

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

fn collect(root: &Path) -> Result<Vec<Source>> {
    if !root.is_dir() {
        return Err(AppError::new("vault.not_found", root.display().to_string()));
    }
    let mut out = Vec::new();
    walk(root, root, &mut out);
    out.sort_by(|a, b| a.rel.cmp(&b.rel));
    Ok(out)
}

fn read_note(root: &Path, source: &Source) -> Option<(NoteMeta, String)> {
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

    pub(crate) fn from_cache(
        root: &Path,
        notes: Vec<(NoteMeta, String)>,
        files: Vec<String>,
        rev: u64,
        built_at: u64,
    ) -> Index {
        let mut index = Index {
            root: root.to_path_buf(),
            rev,
            built_at,
            notes: BTreeMap::new(),
            files,
            by_path: HashMap::new(),
            by_name: HashMap::new(),
            by_alias: HashMap::new(),
            by_file: HashMap::new(),
            backlinks: HashMap::new(),
            tags: BTreeMap::new(),
        };
        for (meta, text) in notes {
            index.notes.insert(meta.path.clone(), Entry { meta, text });
        }
        index.reindex();
        index
    }

    /// 打开库：优先读缓存，读不到就重建并写回。索引坏了不该阻塞编辑。
    pub fn open(root: &Path) -> Result<Index> {
        if let Some(index) = crate::store::load(root) {
            return Ok(index);
        }
        let index = Index::build(root)?;
        let _ = crate::store::save(&index);
        Ok(index)
    }

    pub fn save(&self) -> Result<()> {
        crate::store::save(self)
    }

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

    pub fn status(&self, state: &'static str) -> IndexStatus {
        IndexStatus {
            state,
            rev: self.rev,
            notes: self.note_count(),
            links: self.link_count(),
            root: Some(self.root.to_string_lossy().to_string()),
            built_at: self.built_at,
        }
    }

    pub fn briefs(&self) -> Vec<NoteBrief> {
        self.notes
            .values()
            .map(|entry| NoteBrief {
                path: entry.meta.path.clone(),
                title: entry.meta.title.clone(),
                aliases: entry.meta.aliases.clone(),
                tags: entry.meta.tags.clone(),
                mtime: entry.meta.mtime,
            })
            .collect()
    }

    /// 只取指定路径的轻量元数据。索引事件带的 `changed` 通常只有一两篇，
    /// 每次都重传全库列表等于把增量白白变成全量。
    pub fn briefs_of(&self, paths: &[String]) -> Vec<NoteBrief> {
        paths
            .iter()
            .filter_map(|path| self.notes.get(path))
            .map(|entry| NoteBrief {
                path: entry.meta.path.clone(),
                title: entry.meta.title.clone(),
                aliases: entry.meta.aliases.clone(),
                tags: entry.meta.tags.clone(),
                mtime: entry.meta.mtime,
            })
            .collect()
    }

    pub fn note_paths(&self) -> Vec<String> {
        self.notes.keys().cloned().collect()
    }

    /// 遍历笔记：路径、元数据、正文。搜索与替换共用这一条。
    pub fn each_note(&self) -> impl Iterator<Item = (&str, &NoteMeta, &str)> {
        self.notes
            .iter()
            .map(|(path, entry)| (path.as_str(), &entry.meta, entry.text.as_str()))
    }

    /// 这个名字有没有被别的笔记占用（重命名时判断能不能继续写 basename）。
    pub fn name_collides(&self, stem: &str, except: &str) -> bool {
        self.by_name
            .get(&stem.to_lowercase())
            .is_some_and(|paths| paths.iter().any(|path| path != except))
    }

    pub fn search(&self, input: &str, limit: usize) -> SearchResult {
        crate::search::run(self, input, limit)
    }

    pub fn replace(
        &self,
        input: &str,
        replacement: &str,
        skip: &[String],
    ) -> Result<ReplaceReport> {
        crate::replace::apply(self, &self.root, input, replacement, skip)
    }

    /// 改名/移动。`update_links` 打开时把全库指向它的链接一起改写。
    pub fn rename(
        &mut self,
        from: &str,
        to: &str,
        update_links: bool,
        skip: &[String],
    ) -> Result<RenameReport> {
        let root = self.root.clone();
        talc_vault::rename_path(&root.join(from), &root.join(to))?;

        let report = if update_links && parse::is_markdown(from) && parse::is_markdown(to) {
            crate::rename::rewrite_links(self, &root, from, to, skip)?
        } else {
            RenameReport::default()
        };

        self.notes.remove(from);
        self.files.retain(|item| item != from && item != to);
        self.files.push(to.to_string());
        self.files.sort();

        if parse::is_markdown(to) {
            if let Some(entry) = self.read_entry(&root, to) {
                self.notes.insert(to.to_string(), entry);
            }
        }
        for path in &report.files {
            if let Some(entry) = self.read_entry(&root, path) {
                self.notes.insert(path.clone(), entry);
            }
        }

        self.reindex();
        self.rev += 1;
        Ok(report)
    }

    fn read_entry(&self, root: &Path, rel: &str) -> Option<Entry> {
        let abs = root.join(rel);
        let text = talc_vault::read_text(&abs).ok()?;
        let stamp = talc_vault::stamp(&abs).ok()?;
        let meta = parse::parse(rel, &text, stamp.mtime, stamp.size);
        Some(Entry { meta, text })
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

    pub fn links_of(&self, path: &str) -> LinkInfo {
        let mut backlinks = Vec::new();
        for backref in self.backlinks.get(path).into_iter().flatten() {
            let text = self
                .notes
                .get(&backref.source)
                .map(|entry| line_text(&entry.text, backref.line))
                .unwrap_or_default();
            backlinks.push(BacklinkRef {
                path: backref.source.clone(),
                line: backref.line,
                text,
                embed: backref.embed,
            });
        }
        backlinks.sort_by(|a, b| a.path.cmp(&b.path).then_with(|| a.line.cmp(&b.line)));

        let mut outgoing = Vec::new();
        if let Some(entry) = self.notes.get(path) {
            for link in &entry.meta.links {
                outgoing.push(OutgoingRef {
                    target: link.target.clone(),
                    resolved: link.resolved.clone(),
                    line: link.line,
                    text: line_text(&entry.text, link.line),
                    embed: link.embed,
                });
            }
        }

        LinkInfo {
            backlinks,
            outgoing,
        }
    }

    pub fn tags(&self) -> Vec<TagNode> {
        // 前缀 -> 含该前缀（含子标签）的笔记集合
        let mut prefix: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
        for (tag, paths) in &self.tags {
            let mut acc = String::new();
            for segment in tag.split('/').filter(|item| !item.is_empty()) {
                if !acc.is_empty() {
                    acc.push('/');
                }
                acc.push_str(segment);
                prefix
                    .entry(acc.clone())
                    .or_default()
                    .extend(paths.iter().cloned());
            }
        }
        build_tags(&prefix, "", 1)
    }

    /// 图谱。节点是笔记（可选未解析目标），边是已解析的链接；自链接不画。
    ///
    /// 过滤顺序是"先建全图、再裁剪"：局部图谱要在完整的邻接关系上做 BFS，
    /// 先按标签裁掉节点再算跳数，跳数会因为中间节点被删而凭空变长。
    pub fn graph(&self, query: &GraphQuery) -> GraphData {
        let mut edges: Vec<GraphEdge> = Vec::new();
        let mut seen: HashSet<(String, String)> = HashSet::new();
        let mut degree: HashMap<String, usize> = HashMap::new();

        for (path, entry) in &self.notes {
            for link in &entry.meta.links {
                let target = match &link.resolved {
                    Some(target) => target.clone(),
                    None if query.unresolved => unresolved_id(&link.target),
                    None => continue,
                };
                if target == *path || !seen.insert((path.clone(), target.clone())) {
                    continue;
                }
                *degree.entry(path.clone()).or_default() += 1;
                *degree.entry(target.clone()).or_default() += 1;
                edges.push(GraphEdge {
                    source: path.clone(),
                    target,
                });
            }
        }

        let mut nodes: BTreeMap<String, GraphNode> = BTreeMap::new();
        for (path, entry) in &self.notes {
            nodes.insert(
                path.clone(),
                GraphNode {
                    id: path.clone(),
                    label: entry.meta.title.clone(),
                    tags: entry.meta.tags.clone(),
                    degree: 0,
                    resolved: true,
                },
            );
        }
        if query.unresolved {
            for edge in &edges {
                for id in [&edge.source, &edge.target] {
                    let Some(name) = id.strip_prefix(UNRESOLVED_PREFIX) else {
                        continue;
                    };
                    nodes.entry(id.clone()).or_insert(GraphNode {
                        id: id.clone(),
                        label: name.to_string(),
                        tags: Vec::new(),
                        degree: 0,
                        resolved: false,
                    });
                }
            }
        }
        for (id, node) in nodes.iter_mut() {
            node.degree = degree.get(id).copied().unwrap_or(0);
        }

        let reachable = query
            .focus
            .as_deref()
            .filter(|_| query.depth > 0)
            .map(|focus| reachable_within(&edges, focus, query.depth.min(3)));

        let needle = query
            .search
            .as_deref()
            .map(|text| text.trim().to_lowercase())
            .filter(|text| !text.is_empty());

        nodes.retain(|id, node| {
            if let Some(keep) = &reachable {
                if !keep.contains(id) {
                    return false;
                }
            }
            if !matches_tag(&node.tags, query.tag.as_deref()) {
                return false;
            }
            // 局部图谱的中心节点可能度数为 0，它必须留下，否则视图是空的
            if reachable.is_none() && node.degree == 0 && !query.orphans {
                return false;
            }
            match &needle {
                Some(needle) => format!("{}\n{}", node.label, node.id)
                    .to_lowercase()
                    .contains(needle),
                None => true,
            }
        });

        let kept: HashSet<&str> = nodes.keys().map(String::as_str).collect();
        edges.retain(|edge| {
            kept.contains(edge.source.as_str()) && kept.contains(edge.target.as_str())
        });

        GraphData {
            nodes: nodes.into_values().collect(),
            edges,
        }
    }

    /// 只解析与反向索引。增量更新与全量构建共用同一段，少一条路径就少一类不一致。
    fn reindex(&mut self) {
        self.by_path.clear();
        self.by_name.clear();
        self.by_alias.clear();
        self.by_file.clear();
        self.backlinks.clear();
        self.tags.clear();

        for path in self.notes.keys() {
            self.by_path.insert(path.to_lowercase(), path.clone());
            self.by_name
                .entry(parse::stem(path).to_lowercase())
                .or_default()
                .push(path.clone());
            for alias in &self.notes[path].meta.aliases {
                self.by_alias
                    .entry(alias.to_lowercase())
                    .or_default()
                    .push(path.clone());
            }
        }
        for rel in &self.files {
            let name = rel.rsplit('/').next().unwrap_or(rel).to_lowercase();
            self.by_file.entry(name).or_default().push(rel.clone());
        }

        let lookups = Lookups {
            by_path: &self.by_path,
            by_name: &self.by_name,
            by_alias: &self.by_alias,
            by_file: &self.by_file,
        };
        for entry in self.notes.values_mut() {
            let path = entry.meta.path.clone();
            for link in &mut entry.meta.links {
                link.resolved = resolve::resolve(&lookups, &path, &link.target);
            }
        }

        let mut backlinks: HashMap<String, Vec<Backref>> = HashMap::new();
        let mut tags: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for (path, entry) in &self.notes {
            for link in &entry.meta.links {
                if let Some(target) = &link.resolved {
                    if target != path {
                        backlinks.entry(target.clone()).or_default().push(Backref {
                            source: path.clone(),
                            line: link.line,
                            embed: link.embed,
                        });
                    }
                }
            }
            for tag in &entry.meta.tags {
                tags.entry(tag.clone()).or_default().push(path.clone());
            }
        }

        self.backlinks = backlinks;
        self.tags = tags;
        self.built_at = now_secs();
    }

    /// 单文件更新：读盘、重解析、更新派生表。返回是否发生变化。
    ///
    /// 正文改动（自动保存）走增量路径：只重解析这一篇的出链，摘掉它旧的反链与标签
    /// 再按新结果加回去。一万篇的库上全量 `reindex` 要 50ms，而这里只要几毫秒。
    /// 文件名或别名变了才退回全量——别的笔记里"未解析"的链接可能因此变得可解析。
    pub fn upsert(&mut self, root: &Path, rel: &str) -> Result<bool> {
        let abs = root.join(rel);
        let text = talc_vault::read_text(&abs)?;
        let stamp = talc_vault::stamp(&abs)?;
        let meta = parse::parse(rel, &text, stamp.mtime, stamp.size);

        let previous = self.notes.get(rel).map(|entry| entry.meta.aliases.clone());
        let structural = previous.as_ref() != Some(&meta.aliases);
        self.notes.insert(rel.to_string(), Entry { meta, text });
        if !self.files.iter().any(|item| item == rel) {
            self.files.push(rel.to_string());
        }

        if structural {
            self.reindex();
        } else {
            self.refresh_one(rel);
        }
        self.rev += 1;
        Ok(true)
    }

    /// 只刷新一篇的出链、反链与标签。前提是名字表没有变。
    fn refresh_one(&mut self, path: &str) {
        let lookups = Lookups {
            by_path: &self.by_path,
            by_name: &self.by_name,
            by_alias: &self.by_alias,
            by_file: &self.by_file,
        };

        let mut links: Vec<(Option<String>, usize, bool)> = Vec::new();
        let mut tags: Vec<String> = Vec::new();
        if let Some(entry) = self.notes.get_mut(path) {
            let from = path.to_string();
            for link in &mut entry.meta.links {
                link.resolved = resolve::resolve(&lookups, &from, &link.target);
                links.push((link.resolved.clone(), link.line, link.embed));
            }
            tags = entry.meta.tags.clone();
        }

        for list in self.backlinks.values_mut() {
            list.retain(|backref| backref.source != path);
        }
        self.backlinks.retain(|_, list| !list.is_empty());
        for (target, line, embed) in links {
            if let Some(target) = target {
                if target != path {
                    self.backlinks.entry(target).or_default().push(Backref {
                        source: path.to_string(),
                        line,
                        embed,
                    });
                }
            }
        }

        for list in self.tags.values_mut() {
            list.retain(|item| item != path);
        }
        self.tags.retain(|_, list| !list.is_empty());
        for tag in tags {
            self.tags.entry(tag).or_default().push(path.to_string());
        }

        self.built_at = now_secs();
    }

    pub fn remove(&mut self, rel: &str) -> bool {
        if self.notes.remove(rel).is_none() {
            return false;
        }
        self.files.retain(|item| item != rel);
        self.reindex();
        self.rev += 1;
        true
    }

    /// 对账：把索引拉回与磁盘一致。监听丢事件（git checkout、网络盘）时的兜底。
    pub fn sync(&mut self, root: &Path) -> Result<Vec<String>> {
        let sources = collect(root)?;
        let mut seen: HashSet<String> = HashSet::new();
        let mut changed: Vec<String> = Vec::new();
        let mut dirty = false;

        for source in &sources {
            seen.insert(source.rel.clone());
            if !source.markdown {
                continue;
            }
            let known = self.notes.get(&source.rel);
            let same = known.is_some_and(|entry| {
                entry.meta.mtime == source.mtime && entry.meta.size == source.size
            });
            if same {
                continue;
            }
            changed.push(source.rel.clone());
            if let Some((meta, text)) = read_note(root, source) {
                self.notes.insert(source.rel.clone(), Entry { meta, text });
                dirty = true;
            }
        }

        let gone: Vec<String> = self
            .notes
            .keys()
            .filter(|path| !seen.contains(*path))
            .cloned()
            .collect();
        for rel in &gone {
            self.notes.remove(rel);
            // 删掉的路径也要进 changed：前端按路径增量补元数据时，
            // 只靠"后端没返回"推不出该删哪一条。
            changed.push(rel.clone());
            dirty = true;
        }

        self.files = sources.iter().map(|source| source.rel.clone()).collect();
        if dirty {
            self.reindex();
            self.rev += 1;
        }
        Ok(changed)
    }

    /// 改写之后按路径重读（替换、重命名联动都走这里）。
    pub fn reload(&mut self, root: &Path, paths: &[String]) -> Result<()> {
        let mut dirty = false;
        for rel in paths {
            let abs = root.join(rel);
            match talc_vault::read_text(&abs) {
                Ok(text) => {
                    let stamp = talc_vault::stamp(&abs)?;
                    let meta = parse::parse(rel, &text, stamp.mtime, stamp.size);
                    self.notes.insert(rel.clone(), Entry { meta, text });
                    dirty = true;
                }
                Err(_) => {
                    dirty |= self.notes.remove(rel).is_some();
                }
            }
        }
        if dirty {
            self.reindex();
            self.rev += 1;
        }
        Ok(())
    }

    /// 把索引里存的正文按路径交给调用方（替换时用来写盘）。
    pub fn snapshot_texts(&self, paths: &[String]) -> Vec<(String, String)> {
        paths
            .iter()
            .filter_map(|path| {
                self.notes
                    .get(path)
                    .map(|entry| (path.clone(), entry.text.clone()))
            })
            .collect()
    }

    pub(crate) fn export(&self) -> (Vec<(NoteMeta, String)>, Vec<String>) {
        let notes = self
            .notes
            .values()
            .map(|entry| (entry.meta.clone(), entry.text.clone()))
            .collect();
        (notes, self.files.clone())
    }
}

fn build_tags(
    prefix: &BTreeMap<String, BTreeSet<String>>,
    base: &str,
    depth: usize,
) -> Vec<TagNode> {
    if depth > 16 {
        return Vec::new();
    }
    let mut out = Vec::new();
    for (tag, paths) in prefix {
        let rest = if base.is_empty() {
            tag.as_str()
        } else {
            match tag
                .strip_prefix(base)
                .and_then(|item| item.strip_prefix('/'))
            {
                Some(rest) => rest,
                None => continue,
            }
        };
        // 只处理本层的直接子节点，孙节点交给递归
        if rest.contains('/') {
            continue;
        }
        out.push(TagNode {
            name: rest.to_string(),
            count: paths.len(),
            children: build_tags(prefix, tag, depth + 1),
        });
    }
    out
}

/// 未解析节点的 id 前缀。`?` 不会出现在合法路径里（Windows 禁用、POSIX 也少见），
/// 用它把"磁盘上还没有的笔记"和真实路径分开，前端据此画虚线。
const UNRESOLVED_PREFIX: &str = "?";

fn unresolved_id(target: &str) -> String {
    format!("{UNRESOLVED_PREFIX}{target}")
}

fn matches_tag(tags: &[String], wanted: Option<&str>) -> bool {
    match wanted {
        None => true,
        Some(wanted) => tags
            .iter()
            .any(|item| item == wanted || item.starts_with(&format!("{wanted}/"))),
    }
}

/// 从 `focus` 出发、最多 `depth` 跳能到达的节点（无向 BFS）。
/// 图谱里的"距离"是链接关系，方向不重要——A 链到 B，看 A 时 B 就在一跳内。
fn reachable_within(edges: &[GraphEdge], focus: &str, depth: usize) -> HashSet<String> {
    let mut adjacency: HashMap<&str, Vec<&str>> = HashMap::new();
    for edge in edges {
        adjacency
            .entry(edge.source.as_str())
            .or_default()
            .push(edge.target.as_str());
        adjacency
            .entry(edge.target.as_str())
            .or_default()
            .push(edge.source.as_str());
    }

    let mut visited: HashSet<String> = HashSet::new();
    visited.insert(focus.to_string());
    let mut frontier = vec![focus.to_string()];

    for _ in 0..depth {
        let mut next: Vec<String> = Vec::new();
        for id in &frontier {
            for neighbor in adjacency.get(id.as_str()).into_iter().flatten() {
                if visited.insert((*neighbor).to_string()) {
                    next.push((*neighbor).to_string());
                }
            }
        }
        if next.is_empty() {
            break;
        }
        frontier = next;
    }
    visited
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

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-index-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("项目")).unwrap();
        std::fs::write(
            dir.join("索引.md"),
            "# 索引\n\n- [[笔记]]\n- [[项目/设计]]\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("笔记.md"),
            "---\naliases: [别名]\n---\n\n# 笔记\n\n#项目\n",
        )
        .unwrap();
        std::fs::write(
            dir.join("项目/设计.md"),
            "# 设计\n\n见 [[笔记]] 与 [[不存在]]。\n",
        )
        .unwrap();
        dir
    }

    #[test]
    fn briefs_of_returns_only_requested_paths() {
        let dir = sandbox("briefs");
        let index = Index::build(&dir).unwrap();
        assert_eq!(index.briefs().len(), 3);

        let some = index.briefs_of(&["笔记.md".to_string(), "缺失.md".to_string()]);
        assert_eq!(some.len(), 1);
        assert_eq!(some[0].path, "笔记.md");
    }

    #[test]
    fn builds_backlinks_and_tags() {
        let dir = sandbox("build");
        let index = Index::build(&dir).unwrap();
        assert_eq!(index.note_count(), 3);

        let links = index.links_of("笔记.md");
        assert_eq!(links.backlinks.len(), 2);
        assert!(links
            .backlinks
            .iter()
            .all(|item| item.text.contains("[[笔记]]")));

        let tags = index.tags();
        assert_eq!(tags[0].name, "项目");
        assert_eq!(tags[0].count, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn reports_unresolved_outgoing() {
        let dir = sandbox("unresolved");
        let index = Index::build(&dir).unwrap();
        let links = index.links_of("项目/设计.md");
        assert_eq!(links.outgoing.len(), 2);
        assert!(links.outgoing.iter().any(|item| item.resolved.is_none()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn incremental_upsert_updates_backlinks() {
        let dir = sandbox("upsert");
        let mut index = Index::build(&dir).unwrap();
        std::fs::write(dir.join("新.md"), "# 新\n\n[[笔记]]\n").unwrap();
        index.upsert(&dir, "新.md").unwrap();
        assert_eq!(index.links_of("笔记.md").backlinks.len(), 3);

        std::fs::remove_file(dir.join("新.md")).unwrap();
        // 删除也要报出来：前端按 changed 增量补元数据，靠"没返回"推不出删哪条
        assert_eq!(index.sync(&dir).unwrap(), vec!["新.md".to_string()]);
        assert_eq!(index.links_of("笔记.md").backlinks.len(), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn sync_picks_up_external_edits() {
        let dir = sandbox("sync");
        let mut index = Index::build(&dir).unwrap();
        std::fs::write(
            dir.join("索引.md"),
            "# 索引\n\n- [[笔记]]\n- [[项目/设计]]\n- [[新目标]]\n",
        )
        .unwrap();
        let changed = index.sync(&dir).unwrap();
        assert_eq!(changed, vec!["索引.md".to_string()]);
        assert!(index.links_of("索引.md").outgoing.len() == 3);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn graph_links_notes_once() {
        let dir = sandbox("graph");
        let index = Index::build(&dir).unwrap();
        let graph = index.graph(&GraphQuery::default());
        assert_eq!(graph.nodes.len(), 3);
        assert_eq!(graph.edges.len(), 3);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn graph_local_depth_expands_one_hop_at_a_time() {
        let dir = sandbox("graph-local");
        std::fs::write(dir.join("链.md"), "# 链\n\n[[笔记]]\n").unwrap();
        let index = Index::build(&dir).unwrap();

        let near = index.graph(&GraphQuery {
            focus: Some("索引.md".to_string()),
            depth: 1,
            ..GraphQuery::default()
        });
        // 索引 -> 笔记、项目/设计；链 只连到笔记，一跳之外
        assert_eq!(near.nodes.len(), 3);
        assert!(!near.nodes.iter().any(|node| node.id == "链.md"));

        let far = index.graph(&GraphQuery {
            focus: Some("索引.md".to_string()),
            depth: 2,
            ..GraphQuery::default()
        });
        assert_eq!(far.nodes.len(), 4);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn graph_can_draw_unresolved_targets() {
        let dir = sandbox("graph-unresolved");
        let index = Index::build(&dir).unwrap();

        let plain = index.graph(&GraphQuery::default());
        assert!(!plain.nodes.iter().any(|node| !node.resolved));

        let with_holes = index.graph(&GraphQuery {
            unresolved: true,
            ..GraphQuery::default()
        });
        let hole = with_holes.nodes.iter().find(|node| !node.resolved).unwrap();
        assert_eq!(hole.label, "不存在");
        assert_eq!(hole.id, "?不存在");
        assert_eq!(hole.degree, 1);
        // 多出来的是那一个未解析目标
        assert_eq!(with_holes.nodes.len(), plain.nodes.len() + 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn graph_filters_by_tag_search_and_orphans() {
        let dir = sandbox("graph-filter");
        std::fs::write(dir.join("孤.md"), "# 孤岛\n").unwrap();
        let index = Index::build(&dir).unwrap();

        let tagged = index.graph(&GraphQuery {
            tag: Some("项目".to_string()),
            ..GraphQuery::default()
        });
        assert_eq!(tagged.nodes.len(), 1);
        assert_eq!(tagged.nodes[0].id, "笔记.md");
        assert!(tagged.edges.is_empty());

        let found = index.graph(&GraphQuery {
            search: Some("设计".to_string()),
            ..GraphQuery::default()
        });
        assert_eq!(found.nodes.len(), 1);
        assert_eq!(found.nodes[0].id, "项目/设计.md");

        let with_orphan = index.graph(&GraphQuery::default());
        assert!(with_orphan.nodes.iter().any(|node| node.id == "孤.md"));

        let without_orphan = index.graph(&GraphQuery {
            orphans: false,
            ..GraphQuery::default()
        });
        assert!(!without_orphan.nodes.iter().any(|node| node.id == "孤.md"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn search_matches_text_and_filters() {
        let dir = sandbox("search");
        let index = Index::build(&dir).unwrap();

        let result = index.search("设计", 50);
        assert!(result.hits.iter().any(|hit| hit.path == "项目/设计.md"));
        assert!(result.total >= 1);

        let tagged = index.search("tag:#项目", 50);
        assert_eq!(tagged.files, 1);
        assert_eq!(tagged.hits[0].path, "笔记.md");

        let excluded = index.search("tag:#项目 -笔记", 50);
        assert_eq!(excluded.files, 0);
        let negated = index.search("-设计", 50);
        assert!(negated.hits.iter().all(|hit| !hit.path.contains("设计")));

        assert!(index.search("   ", 50).hits.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rename_rewrites_references() {
        let dir = sandbox("rename");
        let mut index = Index::build(&dir).unwrap();

        let report = index.rename("笔记.md", "改名.md", true, &[]).unwrap();
        assert_eq!(report.rewritten, 2);
        assert_eq!(report.files.len(), 2);

        let text = std::fs::read_to_string(dir.join("索引.md")).unwrap();
        assert!(text.contains("[[改名]]"));
        assert!(!text.contains("[[笔记]]"));
        assert_eq!(index.links_of("改名.md").backlinks.len(), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 性能冒烟：本地跑 `cargo test -p talc-index -- --ignored --nocapture`。
    /// 不进 CI——生成一万个文件在流水线上太慢，而这条断言只用来发现"数量级"退化。
    #[test]
    #[ignore = "manual perf smoke"]
    fn indexes_ten_thousand_notes() {
        let dir = std::env::temp_dir().join(format!("talc-index-big-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        for index in 0..10_000 {
            let body = format!(
                "# 笔记 {index}\n\n#项目/子{}\n\n见 [[笔记 {}]] 与 [[不存在 {}]]。\n\n- [ ] 待办 {index}\n\n{}",
                index % 20,
                (index + 1) % 10_000,
                index % 500,
                "正文占位。".repeat(20)
            );
            std::fs::write(dir.join(format!("n{index}.md")), body).unwrap();
        }

        let started = std::time::Instant::now();
        let mut index = Index::build(&dir).unwrap();
        let build = started.elapsed();
        assert_eq!(index.note_count(), 10_000);

        let started = std::time::Instant::now();
        let result = index.search("tag:#项目 正文", 500);
        let search = started.elapsed();

        let started = std::time::Instant::now();
        index.upsert(&dir, "n0.md").unwrap();
        let incremental = started.elapsed();

        println!(
            "build {build:?} · search {search:?} · upsert {incremental:?} · hits {}",
            result.total
        );
        // release 下按 §5.9 的预算卡；debug 慢一个数量级，放宽但保留数量级防线
        let (build_cap, search_cap, upsert_cap) = if cfg!(debug_assertions) {
            (8_000, 400, 200)
        } else {
            (3_000, 80, 30)
        };

        assert!(result.total > 0);
        assert!(build.as_millis() < build_cap, "build {build:?}");
        assert!(search.as_millis() < search_cap, "search {search:?}");
        assert!(
            incremental.as_millis() < upsert_cap,
            "upsert {incremental:?}"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rename_skips_dirty_buffers() {
        let dir = sandbox("rename-skip");
        let mut index = Index::build(&dir).unwrap();
        let skip = vec!["索引.md".to_string()];
        let report = index.rename("笔记.md", "改名.md", true, &skip).unwrap();
        assert_eq!(report.skipped, skip);
        assert_eq!(report.files, vec!["项目/设计.md".to_string()]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
