//! 一次性打开预取：`prepare_document` 把读盘、解码、换行归一、指纹、图片落点、
//! canvas 预渲染和扩展块清单合并成一次 IPC 往返。

use talc_core::{normalize, Result};
use talc_open::{AssetPrefix, PreparedDocument};

/// 打开一篇文档要用的全部产物，一次给齐。
///
/// `root` 是库根（相对图片回退用），`prefixes` 由前端从站点静态目录传入——
/// 这里只做规范化与转发，解析规则在 `talc-open` crate 里。
#[tauri::command]
pub fn prepare_document(
    path: String,
    root: String,
    prefixes: Vec<AssetPrefix>,
) -> Result<PreparedDocument> {
    let target = normalize(&path)?;
    let base = normalize(&root).unwrap_or_else(|_| target.clone());
    talc_open::prepare(
        &target.to_string_lossy(),
        &base.to_string_lossy(),
        &prefixes,
    )
}

/// 写盘后让缓存失效。前端在 `write_document` 成功后顺手调用。
#[tauri::command]
pub fn forget_document(path: String) -> Result<()> {
    let target = normalize(&path)?;
    talc_open::invalidate(&target.to_string_lossy());
    Ok(())
}
