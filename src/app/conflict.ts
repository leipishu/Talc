import { errorText } from "../notes/errors";
import { readDocument, writeConflict } from "../ipc";
import { t } from "../i18n";
import { snapshotRootFor } from "./diskChange";
import { currentMode, patchTabFields, samePath, sessions } from "./modes/store";
import { baseName } from "./paths";
import { showToast } from "./store";

/** 冲突条上的「保留本地」：先把磁盘上的外部版本备份到 `.talc/conflicts/`，再允许本地覆盖。
 *  备份失败时不收起冲突条，避免本地版本在没有任何退路的情况下冲掉外部改动。 */
export async function keepLocalConflict(path: string): Promise<void> {
  const id = currentMode();
  if (!id) return;
  const tab = sessions[id].tabs.find((item) => samePath(item.path, path));
  if (!tab) return;
  const root = snapshotRootFor(id, sessions[id].root, path);
  try {
    const disk = await readDocument(path);
    await writeConflict(root, baseName(path), disk);
  } catch (error) {
    showToast(t("toast.saveFailed", { reason: errorText(error) }));
    return;
  }
  patchTabFields(id, tab.id, { external: false });
}
