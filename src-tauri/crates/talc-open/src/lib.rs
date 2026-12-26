//! 打开文档的一次性预取。
//!
//! 目标是把「点开一篇文件」从「两次 IPC + 主线程全量扫描 + 首露再解析」压缩成
//! 一次 Rust 往返：读盘 / 解码 / 换行归一 / 指纹、本地图片落点探测、canvas 预渲染、
//! 扩展块预取清单，全部在这里算完，主线程只做一次性 DOM 插入。
//!
//! 边界遵循 ADR-0008：这是一次交互一次往返的 I/O 与批量扫描，不是每键路径；
//! CodeMirror 状态与 KaTeX / Mermaid 的 JS 渲染仍在前端。

mod assets;
mod blocks;
mod canvas;
mod model;
mod scene;
mod text;

use std::path::PathBuf;
use std::sync::Mutex;

use talc_core::{normalize, Result};

pub use model::{AssetPrefix, PreparedBlock, PreparedCanvas, PreparedDocument, PreparedImage};
pub use text::decode;

/// 进程级缓存。`prepare` 是 Tauri 命令，可能从不同线程进来，用 Mutex 保护。
static CACHE: Mutex<Option<text::Cache>> = Mutex::new(None);

fn with_cache<T>(run: impl FnOnce(&mut text::Cache) -> T) -> T {
    let mut guard = match CACHE.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    if guard.is_none() {
        *guard = Some(text::Cache::new());
    }
    // guard 刚被赋值，这里必然是 Some
    let cache = match guard.as_mut() {
        Some(cache) => cache,
        None => return run(&mut text::Cache::new()),
    };
    run(cache)
}

/// 打开一篇文档需要的一切。单次调用完成，结果可直接交给前端。
pub fn prepare(path: &str, root: &str, prefixes: &[AssetPrefix]) -> Result<PreparedDocument> {
    let target = normalize(path)?;
    let stamp = talc_vault::stamp(&target)?;
    let key = target.to_string_lossy().into_owned();

    // 指纹一致就复用：切回已打开过的标签连读盘都不做。
    if let Some(hit) = with_cache(|cache| cache.get(&key, &stamp)) {
        return Ok(hit);
    }

    let decoded = text::decode(&target)?;
    let base = key.clone();
    let images = if text::has_image_ref(&decoded.text) {
        assets::resolve_images(&decoded.text, &base, root, prefixes)
    } else {
        Vec::new()
    };
    let canvas = if text::has_ext_block(&decoded.text) {
        canvas::prepare_canvases(&decoded.text)
    } else {
        Vec::new()
    };
    let blocks = if text::has_ext_block(&decoded.text) {
        blocks::prepare_blocks(&decoded.text)
    } else {
        Vec::new()
    };

    let document = PreparedDocument {
        text: decoded.text,
        eol: decoded.eol.to_string(),
        encoding: decoded.encoding,
        stamp: stamp.clone(),
        images,
        canvas,
        blocks,
    };
    with_cache(|cache| cache.put(key, stamp, document.clone()));
    Ok(document)
}

/// 文件写盘后调用：丢掉该路径的旧缓存，下一次打开重新读。
pub fn invalidate(path: &str) {
    let target = PathBuf::from(path);
    let key = normalize(&target.to_string_lossy())
        .map(|path| path.to_string_lossy().into_owned())
        .unwrap_or_else(|_| path.to_string());
    with_cache(|cache| cache.invalidate(&key));
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn prepare_reads_and_normalizes() {
        let dir = std::env::temp_dir().join(format!("talc-open-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("note.md");
        fs::write(&file, "a\r\nb\r\n").unwrap();

        let path = file.to_string_lossy().into_owned();
        let got = prepare(&path, &dir.to_string_lossy(), &[]).unwrap();
        assert_eq!(got.text, "a\nb\n");
        assert_eq!(got.eol, "\r\n");
        assert_eq!(got.encoding, "utf-8");
        assert_eq!(got.stamp.size, fs::metadata(&file).unwrap().len());

        // UTF-8 BOM 文件：识别出的原始编码要随 PreparedDocument 一起带给前端
        let bom = dir.join("bom.md");
        fs::write(&bom, b"\xEF\xBB\xBFhello\r\n").unwrap();
        let got_bom = prepare(&bom.to_string_lossy(), &dir.to_string_lossy(), &[]).unwrap();
        assert_eq!(got_bom.encoding, "utf-8-bom");

        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn prepare_resolves_local_image() {
        let dir = std::env::temp_dir().join(format!("talc-open-img-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("assets")).unwrap();
        fs::write(dir.join("assets/p.png"), b"png").unwrap();
        let file = dir.join("post.md");
        fs::write(&file, "![p](assets/p.png)\n").unwrap();

        let path = file.to_string_lossy().into_owned();
        let got = prepare(&path, &dir.to_string_lossy(), &[]).unwrap();
        assert_eq!(got.images.len(), 1);
        assert!(got.images[0].path.ends_with("assets/p.png"));

        fs::remove_dir_all(&dir).ok();
    }
}
