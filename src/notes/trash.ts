import { t } from "../i18n";
import { showToast } from "../app/store";
import { emptyTrashBin, purgeTrashEntry, restoreTrashEntry } from "./fs";
import { bumpFs } from "./store/status";
import { workspace } from "./store/workspace";

/** 回收站的三件事：恢复、彻底删除、清空。
 *  单独成模块是因为它们都只碰"回收站"，跟打开/保存/改名没有关系。 */

function codeOf(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  return typeof code === "string" ? code : "unknown";
}

/** 从回收站恢复一条。 */
export async function restoreFromTrash(entryPath: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  try {
    await restoreTrashEntry(root, entryPath);
    bumpFs();
    showToast(t("notes.toast.restored"));
  } catch (error) {
    showToast(t("notes.toast.restoreFailed", { code: codeOf(error) }));
  }
}

/** 彻底删除一条，不可撤销。 */
export async function purgeFromTrash(entryPath: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  try {
    await purgeTrashEntry(root, entryPath);
    bumpFs();
    showToast(t("notes.toast.purged"));
  } catch (error) {
    showToast(t("notes.toast.trashFailed", { code: codeOf(error) }));
  }
}

/** 清空回收站。 */
export async function clearTrash(): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  try {
    await emptyTrashBin(root);
    bumpFs();
    showToast(t("notes.toast.purged"));
  } catch (error) {
    showToast(t("notes.toast.trashFailed", { code: codeOf(error) }));
  }
}
