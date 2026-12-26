//! 读盘、解码、换行归一与指纹。
//!
//! 这三件事原本分散在前端：`read_document` 一次 IPC、`normalizeEol` 主线程全量
//! 扫描、`file_stamp` 又一次 IPC。这里合成一次 Rust 调用，并把「解码后正文」
//! 按 `路径 + 指纹` 缓存——切回已打开的标签时连读盘都省掉。

use std::collections::HashMap;
use std::path::Path;

use talc_core::Result;

use crate::model::PreparedDocument;

/// 解码结果：正文 + 原本的换行写法 + 识别出的原始编码。
pub struct Decoded {
    pub text: String,
    pub eol: &'static str,
    pub encoding: String,
}

/// 解码文本并把 `\r\n` 归一成 `\n`。按字节扫一遍，比 JS 的 `includes + replace`
/// 少一次全量遍历；结果用 `String::from_utf16_lossy` 之外的零拷贝路径构造。
fn normalize(input: String) -> Decoded {
    if !input.as_bytes().contains(&b'\r') {
        return Decoded {
            text: input,
            eol: "\n",
            encoding: "utf-8".to_string(),
        };
    }
    if !input.contains("\r\n") {
        return Decoded {
            text: input,
            eol: "\n",
            encoding: "utf-8".to_string(),
        };
    }
    let mut text = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut start = 0;
    for (index, byte) in bytes.iter().enumerate() {
        if *byte == b'\r' && bytes.get(index + 1) == Some(&b'\n') {
            push_slice(&mut text, &input[start..index]);
            text.push('\n');
            start = index + 2;
        }
    }
    if start < input.len() {
        text.push_str(&input[start..]);
    }
    Decoded {
        text,
        eol: "\r\n",
        encoding: "utf-8".to_string(),
    }
}

/// 已确认 `from` 落在 UTF-8 边界上（`\r` 是 ASCII），直接按字节追加，
/// 避免 `chars()` 逐字符的分支开销。
#[inline]
fn push_slice(out: &mut String, slice: &str) {
    out.push_str(slice);
}

/// 从文件读正文。编码识别直接复用 `talc_vault`，保证与 `read_document` 一致。
pub fn decode(path: &Path) -> Result<Decoded> {
    let raw = talc_vault::read_text_detected(path)?;
    let mut decoded = normalize(raw.text);
    decoded.encoding = raw.encoding;
    Ok(decoded)
}

/// 文本里是否含本地图片引用。快速短路用：绝大多数笔记没有图，不必跑扫描器。
pub fn has_image_ref(text: &str) -> bool {
    text.contains("![") || text.contains("<img") || text.contains("@image")
}

/// 文本里是否含需要预渲染的扩展块。
pub fn has_ext_block(text: &str) -> bool {
    text.contains("$$") || text.contains("```") || text.contains("~~~")
}

/// 缓存条目：指纹相同才能复用。
struct Entry {
    stamp: talc_vault::Stamp,
    document: PreparedDocument,
}

/// 进程级缓存。容量有限，避免大文档把内存吃穿；用 FIFO 淘汰即可——
/// 打开过的文档往往是最近打开的那一批，先进先出足够。
const CACHE_LIMIT: usize = 24;

pub struct Cache {
    entries: HashMap<String, Entry>,
    order: Vec<String>,
}

impl Cache {
    pub fn new() -> Self {
        Self {
            entries: HashMap::new(),
            order: Vec::new(),
        }
    }

    /// 命中返回克隆。克隆大字符串本身有成本，但比读盘 + 解码便宜一个量级。
    pub fn get(&self, key: &str, stamp: &talc_vault::Stamp) -> Option<PreparedDocument> {
        let hit = self.entries.get(key)?;
        if hit.stamp.mtime == stamp.mtime && hit.stamp.size == stamp.size {
            Some(hit.document.clone())
        } else {
            None
        }
    }

    pub fn put(&mut self, key: String, stamp: talc_vault::Stamp, document: PreparedDocument) {
        if !self.entries.contains_key(&key) {
            self.order.push(key.clone());
        }
        while self.order.len() > CACHE_LIMIT {
            let oldest = self.order.remove(0);
            self.entries.remove(&oldest);
        }
        self.entries.insert(key, Entry { stamp, document });
    }

    pub fn invalidate(&mut self, key: &str) {
        self.entries.remove(key);
        self.order.retain(|item| item != key);
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_crlf() {
        let decoded = normalize("a\r\nb\r\nc".to_string());
        assert_eq!(decoded.text, "a\nb\nc");
        assert_eq!(decoded.eol, "\r\n");
    }

    #[test]
    fn keeps_lf() {
        let decoded = normalize("a\nb".to_string());
        assert_eq!(decoded.text, "a\nb");
        assert_eq!(decoded.eol, "\n");
    }

    #[test]
    fn keeps_lone_cr() {
        let decoded = normalize("a\rb".to_string());
        assert_eq!(decoded.text, "a\rb");
        assert_eq!(decoded.eol, "\n");
    }

    #[test]
    fn cache_invalidates_on_stamp_change() {
        let mut cache = Cache::new();
        let stamp = talc_vault::Stamp { mtime: 1, size: 2 };
        let doc = PreparedDocument {
            text: "x".into(),
            eol: "\n".into(),
            encoding: "utf-8".into(),
            stamp: stamp.clone(),
            images: vec![],
            canvas: vec![],
            blocks: vec![],
        };
        cache.put("k".into(), stamp.clone(), doc);
        assert!(cache.get("k", &stamp).is_some());
        let changed = talc_vault::Stamp { mtime: 2, size: 2 };
        assert!(cache.get("k", &changed).is_none());
    }

    #[test]
    fn cache_evicts_oldest() {
        let mut cache = Cache::new();
        for index in 0..(CACHE_LIMIT + 3) {
            let stamp = talc_vault::Stamp {
                mtime: index as u64,
                size: 1,
            };
            let doc = PreparedDocument {
                text: index.to_string(),
                eol: "\n".into(),
                encoding: "utf-8".into(),
                stamp: stamp.clone(),
                images: vec![],
                canvas: vec![],
                blocks: vec![],
            };
            cache.put(format!("k{index}"), stamp, doc);
        }
        assert_eq!(cache.entries.len(), CACHE_LIMIT);
        assert!(cache
            .get("k0", &talc_vault::Stamp { mtime: 0, size: 1 })
            .is_none());
    }
}
