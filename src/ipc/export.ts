import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { ExportReport } from "./bindings/ExportReport";
import type { ExportRequest } from "./bindings/ExportRequest";
import type { TableExportRequest } from "./bindings/TableExportRequest";

/** 导出的 IPC 边界。转换全在 `talc-converter` 里，前端只负责准备请求
 *  （缓冲正文、库根、预渲染的图表 SVG）与展示结果。
 *
 *  一次导出一次往返：不逐块调用，也不让 Rust 去读磁盘上的旧版本。 */

export type { CalloutLabels } from "./bindings/CalloutLabels";
export type { CodeSpan } from "./bindings/CodeSpan";
export type { ExportFormat } from "./bindings/ExportFormat";
export type { ExportOptions } from "./bindings/ExportOptions";
export type { ExportReport } from "./bindings/ExportReport";
export type { ExportRequest } from "./bindings/ExportRequest";
export type { ExportTheme } from "./bindings/ExportTheme";
export type { ExportWarning } from "./bindings/ExportWarning";
export type { Paper } from "./bindings/Paper";
export type { RenderedAsset } from "./bindings/RenderedAsset";
export type { TableExportRequest } from "./bindings/TableExportRequest";

export async function exportDocument(request: ExportRequest): Promise<ExportReport> {
  requireDesktop();
  return invoke<ExportReport>("export_document", { request });
}

/** 导出前抓远程图片：Rust 侧用系统 curl，避开 WebView CORS。 */
export async function fetchRemoteImage(url: string): Promise<string> {
  requireDesktop();
  return invoke<string>("fetch_remote_image", { url });
}

/** 导出弹窗左侧的实时预览：返回一段完整 HTML（Word/PDF 走打印主题的 HTML 近似）。 */
export async function previewExport(request: ExportRequest): Promise<string> {
  requireDesktop();
  return invoke<string>("preview_export", { request });
}

/** 表格导出：输入是编辑器里那张表的行列，不经过 Markdown。 */
export async function exportTable(request: TableExportRequest): Promise<ExportReport> {
  requireDesktop();
  return invoke<ExportReport>("export_table", { request });
}
