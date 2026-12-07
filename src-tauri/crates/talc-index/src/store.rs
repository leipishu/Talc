//! 索引缓存：`.talc/index/index.v1`。
//!
//! 索引是缓存不是真相：版本或库根对不上、文件损坏、读不出来，一律当没有，
//! 调用方退回全量重建。宁可多花三秒，也不要拿着别人的索引回答查询。

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use talc_core::{codes, AppError, Result};

use crate::index::Index;
use crate::model::NoteMeta;

/// 缓存格式版本。**解析规则变了也要 +1**：索引里存的是解析结果，
/// 只改 parser 不改版本，老缓存会继续返回旧结果（比如新认出来的标签永远不出现）。
const VERSION: u32 = 3;
const CACHE: &str = ".talc/index/index.v1";

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredNote {
    meta: NoteMeta,
    text: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Payload {
    version: u32,
    root: String,
    rev: u64,
    built_at: u64,
    files: Vec<String>,
    notes: Vec<StoredNote>,
}

fn cache_path(root: &Path) -> PathBuf {
    root.join(CACHE)
}

fn fingerprint(root: &Path) -> String {
    root.to_string_lossy().replace('\\', "/").to_lowercase()
}

/// 读缓存。任何一项对不上都返回 None，由调用方重建。
pub fn load(root: &Path) -> Option<Index> {
    let raw = std::fs::read_to_string(cache_path(root)).ok()?;
    let payload: Payload = serde_json::from_str(&raw).ok()?;
    if payload.version != VERSION || payload.root != fingerprint(root) {
        return None;
    }

    let notes = payload
        .notes
        .into_iter()
        .map(|note| (note.meta, note.text))
        .collect();
    Some(Index::from_cache(
        root,
        notes,
        payload.files,
        payload.rev,
        payload.built_at,
    ))
}

/// 写缓存。先写临时文件再改名，进程被杀也不会留下半份索引。
pub fn save(index: &Index) -> Result<()> {
    let root = index.root();
    let path = cache_path(root);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|err| AppError::io(codes::INDEX_UNWRITABLE, &err))?;
    }

    let (notes, files) = index.export();
    let payload = Payload {
        version: VERSION,
        root: fingerprint(root),
        rev: index.rev(),
        built_at: index.built_at(),
        files,
        notes: notes
            .into_iter()
            .map(|(meta, text)| StoredNote { meta, text })
            .collect(),
    };
    let body = serde_json::to_string(&payload)
        .map_err(|err| AppError::new(codes::INDEX_SERIALIZE, err.to_string()))?;

    let temp = path.with_extension("tmp");
    std::fs::write(&temp, body).map_err(|err| AppError::io(codes::INDEX_UNWRITABLE, &err))?;
    std::fs::rename(&temp, &path).map_err(|err| AppError::io(codes::INDEX_UNWRITABLE, &err))
}
