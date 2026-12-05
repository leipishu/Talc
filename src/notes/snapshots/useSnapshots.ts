import { createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { Snapshot } from "../../ipc/notes";
import { listSnapshots, readSnapshot } from "../fs";
import { workspace } from "../store/workspace";

/** 快照列表与预览内容。两个资源分开取：
 *  列表只要文件名与大小，正文按选中项单独读——一版可能几十 KB，
 *  打开面板就把所有版本读进内存没有意义。 */
export function useSnapshots(path: () => string) {
  const [selected, setSelected] = createSignal<number | null>(null);

  const [list] = createResource(
    () => [workspace.vault, path()] as const,
    async ([root, target]) => {
      if (!root) return [] as Snapshot[];
      try {
        return await listSnapshots(root, target);
      } catch {
        return [] as Snapshot[];
      }
    },
  );

  const [text] = createResource(
    () => {
      const id = selected();
      const root = workspace.vault;
      return id === null || !root ? null : ([root, path(), id] as const);
    },
    async (src) => {
      if (!src) return "";
      try {
        return await readSnapshot(src[0], src[1], src[2]);
      } catch {
        return t("notes.snapshots.unreadable");
      }
    },
  );

  return { rows: () => list() ?? [], text, selected, setSelected };
}
