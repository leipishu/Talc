//! 跨 IPC 的契约类型。Rust 是唯一事实源：前端只 `export type` 再导出，
//! 不手写 interface（见 AGENTS.md 第 2 条）。

use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ExportFormat {
    Md,
    Html,
    Docx,
    Pdf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ExportTheme {
    /// 白底黑字，屏幕阅读用。
    Light,
    /// 深色底：只对 HTML 生效，Word/PDF 固定走打印主题。
    Dark,
    /// 打印主题：与 Light 一致，但去掉交互元素与阴影。
    Print,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum Paper {
    A4,
    Letter,
}

/// callout 标题文案由前端给：Rust 不持有面向用户的字符串。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CalloutLabels {
    pub note: String,
    pub tip: String,
    pub important: String,
    pub warning: String,
    pub caution: String,
    /// `:::` 容器标题；默认回退到同名提示块文案。
    #[serde(default)]
    pub info: Option<String>,
    #[serde(default)]
    pub details: Option<String>,
}

impl Default for CalloutLabels {
    fn default() -> Self {
        Self {
            note: "Note".into(),
            tip: "Tip".into(),
            important: "Important".into(),
            warning: "Warning".into(),
            caution: "Caution".into(),
            info: Some("Info".into()),
            details: Some("Details".into()),
        }
    }
}

impl CalloutLabels {
    pub fn of(&self, kind: crate::ir::CalloutKind) -> &str {
        use crate::ir::CalloutKind;
        match kind {
            CalloutKind::Note => &self.note,
            CalloutKind::Tip => &self.tip,
            CalloutKind::Important => &self.important,
            CalloutKind::Warning => &self.warning,
            CalloutKind::Caution => &self.caution,
        }
    }

    /// `:::` 容器的默认标题（自定义标题优先，由调用方覆盖）。
    pub fn of_container(&self, kind: crate::ir::ContainerKind) -> &str {
        use crate::ir::ContainerKind;
        match kind {
            ContainerKind::Tip => &self.tip,
            ContainerKind::Info => self.info.as_deref().unwrap_or(&self.note),
            ContainerKind::Warning => &self.warning,
            ContainerKind::Danger => &self.caution,
            ContainerKind::Details => self.details.as_deref().unwrap_or(&self.note),
        }
    }
}

/// 前端预渲染产物。按 `kind + source` 配对，不引入哈希，两边不会算错：
/// - `mermaid` / `canvas`：`svg` 给 HTML，`png`（base64）给 DOCX；
/// - `code:<lang>`：`spans` 是前端 highlight.js 算好的逐行高亮片段；
/// - `image`：`source` 是远程 URL，`bytes` 是前端下载好的 base64 原图。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RenderedAsset {
    pub kind: String,
    pub source: String,
    #[serde(default)]
    pub svg: Option<String>,
    #[serde(default)]
    pub png: Option<String>,
    #[serde(default)]
    pub spans: Option<Vec<Vec<CodeSpan>>>,
    #[serde(default)]
    pub bytes: Option<String>,
}

/// 一段带颜色的代码片段。`color` 是 `#rrggbb`，None 表示正文色。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct CodeSpan {
    pub text: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ExportOptions {
    /// 目标路径。None 表示"同目录、同名、换扩展名"。
    pub target: Option<String>,
    pub theme: ExportTheme,
    pub paper: Paper,
    pub margin_mm: f32,
    pub toc: bool,
    pub page_numbers: bool,
    /// HTML / PDF：把图片读成 base64 内嵌，产物是单文件。
    pub embed_images: bool,
    /// 正文缩放，0.85–1.25。
    pub scale: f32,
    /// 行高倍率，0.85–1.35，1 为默认。
    pub line_height: f32,
    /// 代码块是否做语法高亮。
    pub highlight_code: bool,
    /// 图片最大宽度占版心的百分比（40–100）。
    pub image_width: f32,
    pub labels: CalloutLabels,
    /// 仅 HTML：附加样式表。前端用它塞 KaTeX 的 CSS（字体已内联成 data URI），
    /// Rust 不持有任何前端资源。
    pub extra_css: Option<String>,
}

impl Default for ExportOptions {
    fn default() -> Self {
        Self {
            target: None,
            theme: ExportTheme::Print,
            paper: Paper::A4,
            margin_mm: 20.0,
            toc: false,
            page_numbers: true,
            embed_images: true,
            scale: 1.0,
            line_height: 1.0,
            highlight_code: true,
            image_width: 80.0,
            labels: CalloutLabels::default(),
            extra_css: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ExportRequest {
    /// 源文件绝对路径：默认输出名、相对图片解析、库根推断都靠它。
    pub path: String,
    /// 库根。None 时取源文件所在目录。
    pub root: Option<String>,
    /// 编辑器缓冲（含未保存改动）。
    pub text: String,
    pub format: ExportFormat,
    #[serde(default)]
    pub options: ExportOptions,
    #[serde(default)]
    pub assets: Vec<RenderedAsset>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ExportWarning {
    /// 稳定的点分标识，前端按 `export.warn.<code>` 查文案。
    pub code: String,
    /// 仅开发者可读，不进界面正文。
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ExportReport {
    pub path: String,
    #[ts(type = "number")]
    pub bytes: u64,
    #[ts(type = "number")]
    pub elapsed_ms: u64,
    pub warnings: Vec<ExportWarning>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct TableExportRequest {
    /// 源笔记路径：只用来推默认文件名。
    pub path: Option<String>,
    pub rows: Vec<Vec<String>>,
    /// `""` / `left` / `center` / `right`，与 `TableData.align` 同口径。
    pub align: Vec<String>,
    /// 首行是否表头。
    pub header: bool,
    pub target: Option<String>,
}
