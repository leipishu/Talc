import { t } from "../i18n";
import { samePath } from "../app/paths";
import { showToast } from "../app/store";
import { openExport } from "../app/export/state";
import type { ExportTarget } from "../app/export/target";
import { readNote } from "./fs";
import { workspace } from "./store/workspace";
import { activeTab } from "./store/tabs";

/** 笔记侧的导出入口。
 *
 *  笔记的标签存在自己的 store 里（`notes/store`），共享外壳那套 `targetOf`
 *  看不到它们；反过来把笔记 store 塞进 `app/export` 又会让启动包背上整条
 *  笔记状态链。所以目标在这里拼，只把拼好的纯数据交给 `app/export`。 */

function titleOf(path: string): string {
  return (path.split(/[\\/]/).pop() ?? path).replace(/\.mdx?$/i, "");
}

/** 已打开的标签 → 导出目标。没打开就没有缓冲可用。 */
export function notesTarget(tabId: string): ExportTarget | null {
  const tab = workspace.tabs[tabId];
  if (!tab || !tab.path || tab.kind !== "note") return null;
  return {
    path: tab.path,
    text: tab.text,
    root: workspace.vault,
    title: titleOf(tab.path),
  };
}

/** 焦点栏当前那一篇。 */
export function notesActiveTarget(): ExportTarget | null {
  const tab = activeTab();
  return tab ? notesTarget(tab.id) : null;
}

export function openNotesExport(tabId?: string): void {
  const target = tabId ? notesTarget(tabId) : notesActiveTarget();
  if (target) openExport(target);
}

/** 文件树里的文件：已打开就导出缓冲，没打开就读盘。
 *  与"只导出已打开文件"的口径不冲突——侧栏右键的对象本来就是那个文件，
 *  读盘只是把它的当前内容取出来，不会读到别的文件。 */
export async function openNotesExportForPath(path: string): Promise<void> {
  const open = Object.values(workspace.tabs).find((tab) => samePath(tab.path, path));
  if (open) {
    openNotesExport(open.id);
    return;
  }
  const root = workspace.vault;
  if (!root) {
    showToast(t("export.readFailed"));
    return;
  }
  try {
    const text = await readNote(root, path);
    openExport({ path, text, root, title: titleOf(path) });
  } catch {
    showToast(t("export.readFailed"));
  }
}
