import { save } from "@tauri-apps/plugin-dialog";
import { t } from "../../i18n";
import type { ExportFormat } from "../../ipc/export";
import { FORMATS } from "./run";

/** 导出前让用户挑保存位置。返回 null 表示取消——调用方直接收手，不报错也不关弹窗。
 *
 *  文件名只给建议值：系统对话框负责改名、建目录与覆盖确认，
 *  Rust 侧拿到显式目标后原样写，不再自动加序号。 */
export async function pickExportTarget(
  path: string,
  format: ExportFormat | "xlsx",
): Promise<string | null> {
  const name = path.split(/[\\/]/).pop() || "导出";
  const stem = name.replace(/\.[^.]+$/, "");
  const item = FORMATS.find((entry) => entry.id === format);
  const ext = format === "xlsx" ? "xlsx" : (item?.ext ?? `.${format}`).replace(/^\./, "");
  const label = format === "xlsx" ? "Excel" : t(item?.label ?? "export.format.md");
  return save({
    title: t("export.saveTitle"),
    defaultPath: `${stem}.${ext}`,
    filters: [{ name: label, extensions: [ext] }],
  });
}
