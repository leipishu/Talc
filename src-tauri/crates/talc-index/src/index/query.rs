//! 查询入口：元数据、反链出链、搜索替换、改名联动。
//!
//! 这里的方法只读索引，唯一的例外是 `rename` 与 `replace`——它们按设计
//! 要改盘，然后通过 `update` 的路径把索引拉回来。

use talc_core::Result;

use crate::model::{
    BacklinkRef, LinkInfo, NoteBrief, NoteMeta, OutgoingRef, RenameReport, ReplaceReport,
    SearchResult,
};
use crate::parse;

use super::{line_text, Index};

impl Index {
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
}
