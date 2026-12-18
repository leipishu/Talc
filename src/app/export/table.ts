import { t, type MessageKey } from "../../i18n";
import { asErrorCode } from "../../ipc/codes";
import { isDesktop } from "../../ipc";
import { exportTable } from "../../ipc/export";
import type { TableData } from "../../editor/table/gfm";
import { showToast } from "../store";
import { pickExportTarget } from "./pickTarget";

function errorText(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  const key = `errors.${asErrorCode(typeof code === "string" ? code : "unknown")}`;
  return t(key as MessageKey);
}

/** 表格工具条的导出：不弹窗，直接把这一张表写成 xlsx。
 *
 *  输入是编辑器里已经解析好的行列，不经过 Markdown——少一次解析就少一处
 *  可能对不上的地方。默认落在源笔记旁边，同名冲突由 Rust 自动加序号。 */
export async function exportTableFromEditor(path: string | null, data: TableData): Promise<void> {
  if (!isDesktop) {
    showToast(t("export.desktopOnly"));
    return;
  }
  if (!path) {
    showToast(t("export.table.unsaved"));
    return;
  }
  try {
    const target = await pickExportTarget(path, "xlsx");
    if (!target) return;
    const report = await exportTable({
      path,
      rows: data.rows,
      align: data.align,
      header: data.rows.length > 1,
      target,
    });
    showToast(t("export.done", { name: report.path.split(/[\\/]/).pop() ?? report.path }));
  } catch (error) {
    showToast(errorText(error));
  }
}
