import { t, type MessageKey } from "../../i18n";
import { asErrorCode } from "../../ipc/codes";
import {
  exportDocument,
  type ExportFormat,
  type ExportOptions,
  type ExportReport,
  type ExportTheme,
  type Paper,
} from "../../ipc/export";
import { revealPath } from "../../ipc";
import { showToast } from "../store";
import { collectAssets } from "./assets";
import { pickExportTarget } from "./pickTarget";
import { closeExport } from "./state";
import type { ExportTarget } from "./target";

/** 默认选项。`target` 由导出时的系统对话框填进来；这里留 null。 */
export function baseOptions(): ExportOptions {
  return {
    target: null,
    theme: "print",
    paper: "a4",
    marginMm: 20,
    toc: false,
    pageNumbers: true,
    embedImages: true,
    scale: 1,
    lineHeight: 1,
    highlightCode: true,
    imageWidth: 80,
    labels: {
      note: t("callout.note"),
      tip: t("callout.tip"),
      important: t("callout.important"),
      warning: t("callout.warning"),
      caution: t("callout.caution"),
      info: t("callout.info"),
      details: t("callout.details"),
    },
    extraCss: null,
  };
}

export type FormatId = "md" | "html" | "docx" | "pdf";

/** 弹窗里的格式与 Rust 的 `ExportFormat` 一一对应。 */
export const FORMATS: { id: FormatId; label: MessageKey; ext: string }[] = [
  { id: "md", label: "export.format.md", ext: ".md" },
  { id: "html", label: "export.format.html", ext: ".html" },
  { id: "docx", label: "export.format.docx", ext: ".docx" },
  { id: "pdf", label: "export.format.pdf", ext: ".pdf" },
];

export const THEMES: { id: ExportTheme; label: MessageKey }[] = [
  { id: "print", label: "export.theme.print" },
  { id: "light", label: "export.theme.light" },
  { id: "dark", label: "export.theme.dark" },
];

export const PAPERS: { id: Paper; label: MessageKey }[] = [
  { id: "a4", label: "export.paper.a4" },
  { id: "letter", label: "export.paper.letter" },
];

function errorText(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  const key = `errors.${asErrorCode(typeof code === "string" ? code : "unknown")}`;
  return t(key as MessageKey);
}

/** 执行一次导出。先弹系统保存对话框；取消就原地返回，不关弹窗也不报成功。
 *  图表渲染失败不算失败，Rust 会降级成代码块并在报告里列出来。 */
export async function runExport(
  target: ExportTarget,
  format: ExportFormat,
  options: ExportOptions,
): Promise<ExportReport | null> {
  try {
    const picked = await pickExportTarget(target.path, format);
    if (!picked) return null;
    const chosen: ExportOptions = { ...options, target: picked };

    // 只有会用到图的格式才去渲染：md 与纯文本导出不该为了两秒钟的图表白等。
    // 深色主题只对 HTML 生效——Word / PDF 固定走打印主题，图也必须用浅色墨，
    // 否则就是白底白字：节点框在、文字看不见。
    const dark = format === "html" && options.theme === "dark";
    const assets =
      format === "md"
        ? []
        : await collectAssets(target.text, {
            dark,
            needPng: format === "docx",
            needImages: format !== "html" || options.embedImages,
            highlight: options.highlightCode,
          });
    const report = await exportDocument({
      path: target.path,
      root: target.root,
      text: target.text,
      format,
      options: chosen,
      assets,
    });
    closeExport();
    showToast(t("export.done", { name: report.path.split(/[\\/]/).pop() ?? report.path }));
    if (report.warnings.length > 0) {
      console.warn("[talc] 导出告警", report.warnings);
    }
    return report;
  } catch (error) {
    showToast(errorText(error));
    return null;
  }
}

/** 导出完成后在文件管理器里定位产物。 */
export function revealReport(report: ExportReport): void {
  void revealPath(report.path).catch(() => undefined);
}
