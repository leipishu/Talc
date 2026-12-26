//! 跨 IPC 的契约类型。Rust 是唯一事实源，ts-rs 直接生成前端绑定。

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use talc_vault::Stamp;

/// 站点静态目录前缀：`/images` → `static/images`。与 `src/editor/assets.ts`
/// 的 `setAssetPrefixes` 同一口径，由前端在调用时传入。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct AssetPrefix {
    pub url: String,
    pub path: String,
}

/// 一张本地图片的解析结果。`src` 是正文里写的原文，`path` 是第一个真实存在的
/// 候选绝对路径（已归一化成 `/`）。网络图不会出现在这里——前端原样保留。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct PreparedImage {
    pub src: String,
    /// 解析时用的基准文档路径，前端据此区分同路径不同目录的引用。
    pub base: String,
    /// `![[…]]` 按库根解析，而不是文档目录。
    pub root_relative: bool,
    pub path: String,
}

/// 一个 canvas 块的预渲染结果。`code` 与 `ExtBlockWidget` 拿到的正文一致，
/// 前端按它查表，首露时直接插 `svg`，不再跑 `parseScene` + `sceneSvg`。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct PreparedCanvas {
    pub code: String,
    pub svg: String,
}

/// 一个需要 JS 渲染的扩展块（公式 / 图表）。Rust 只负责识别，让前端在空闲时
/// 预加载对应模块并渲染进缓存——渲染本身留在 JS（KaTeX / Mermaid 是 JS 库）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct PreparedBlock {
    pub kind: String,
    pub code: String,
    pub display: bool,
}

/// 一次打开要用的全部产物。单个 IPC 往返返回，主线程零解析。
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct PreparedDocument {
    /// 已归一化为 `\n` 的正文，可直接喂给 CodeMirror。
    pub text: String,
    /// 文件原本的换行：`"\n"` 或 `"\r\n"`，写盘时还原用。
    pub eol: String,
    /// 文件原本的编码：`"utf-8" | "utf-8-bom" | "gb18030" | "utf-16le" | "utf-16be"`，写盘按它写回。
    pub encoding: String,
    pub stamp: Stamp,
    /// 本地图片引用 → 已验证存在的绝对路径。
    pub images: Vec<PreparedImage>,
    /// canvas 块 → 预渲染 SVG。
    pub canvas: Vec<PreparedCanvas>,
    /// 公式 / 图表块 → 前端空闲预渲染清单。
    pub blocks: Vec<PreparedBlock>,
}
