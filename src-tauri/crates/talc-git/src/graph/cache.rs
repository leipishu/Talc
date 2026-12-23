//! 图快照缓存：键是 `(仓库, 引用指纹, 范围)`。
//!
//! 引用一变（提交、切分支、fetch、打标签）整份失效，不会出现"图与分支列表对不上"。
//! 缓存只是加速：每页请求都按偏移从快照切片，快照不够长时从头补算到需要的长度。

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

use talc_core::Result;

use crate::model::{CommitGraphQuery, GraphPage, GraphRow};
use crate::repo;

use super::{compute, scope_key, MAX_LIMIT, MAX_ROWS};

const MAX_ENTRIES: usize = 8;

struct Entry {
    rows: Vec<GraphRow>,
    /// 遍历已经走完（或已到上限），不会再有新行。
    exhausted: bool,
    truncated: bool,
}

fn cache() -> &'static Mutex<HashMap<String, Entry>> {
    static CACHE: OnceLock<Mutex<HashMap<String, Entry>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn slice(entry: &Entry, offset: usize, limit: usize) -> GraphPage {
    let total = entry.rows.len();
    let start = offset.min(total);
    let end = (start + limit).min(total);
    let rows = entry.rows[start..end].to_vec();
    let has_more = end < total || (!entry.exhausted && !entry.truncated);
    GraphPage {
        rows,
        next_offset: if has_more { Some(end as u32) } else { None },
        complete: !has_more,
        truncated: entry.truncated,
    }
}

pub(super) fn page(root: &Path, query: &CommitGraphQuery) -> Result<GraphPage> {
    let limit = query.limit.clamp(1, MAX_LIMIT) as usize;
    let offset = query.offset as usize;
    let fingerprint = repo::refs_fingerprint(root)?;
    let key = format!(
        "{}|{}|{}",
        root.to_string_lossy(),
        fingerprint,
        scope_key(query)
    );

    if let Ok(map) = cache().lock() {
        if let Some(entry) = map.get(&key) {
            if entry.exhausted || entry.truncated || entry.rows.len() >= offset + limit {
                return Ok(slice(entry, offset, limit));
            }
        }
    }

    let want = (offset + limit).min(MAX_ROWS);
    let (rows, exhausted, truncated) = compute(root, query, want)?;
    let entry = Entry {
        rows,
        exhausted: exhausted || truncated,
        truncated,
    };
    let page = slice(&entry, offset, limit);
    if let Ok(mut map) = cache().lock() {
        if map.len() >= MAX_ENTRIES {
            map.clear();
        }
        map.insert(key, entry);
    }
    Ok(page)
}
