//! 缓存读写：打开库时优先读磁盘缓存，坏掉就重建并写回。
//!
//! 索引随时可以丢弃，缓存只影响启动耗时，不影响正确性。

use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use talc_core::Result;

use crate::model::NoteMeta;

use super::{Entry, Index};

impl Index {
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

    pub(crate) fn export(&self) -> (Vec<(NoteMeta, String)>, Vec<String>) {
        let notes = self
            .notes
            .values()
            .map(|entry| (entry.meta.clone(), entry.text.clone()))
            .collect();
        (notes, self.files.clone())
    }
}
