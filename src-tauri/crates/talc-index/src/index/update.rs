//! 增量更新与对账：单篇 upsert、删除、全库 sync、改写后 reload。
//!
//! 全量 `reindex` 是唯一派生表的来源：增量路径只做"摘掉旧的反链与标签、
//! 再按新结果加回去"，一旦名字表变化就退回全量。

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use talc_core::Result;

use crate::parse;
use crate::resolve::{self, Lookups};

use super::build::{collect, read_note};
use super::{now_secs, Backref, Entry, Index};

impl Index {
    /// 只解析与反向索引。增量更新与全量构建共用同一段，少一条路径就少一类不一致。
    pub(super) fn reindex(&mut self) {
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
}
