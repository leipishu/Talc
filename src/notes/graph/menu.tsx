import { t } from "../../i18n";
import { TreeMenu } from "../explorer/TreeMenu";
import type { MenuItem } from "../explorer/TreeMenu";
import { revealNoteFile, trashNoteFile } from "../fileOps";
import { baseName, notePath } from "../fs";
import { createFromLink, openPath } from "../links/open";
import { openSnapshots } from "../snapshots/store";
import { workspace } from "../store/workspace";
import { closeGraph, filters, patchFilters } from "./store";

/** 图谱节点的右键菜单。
 *
 *  条目与文件树对齐（打开、复制、定位、历史、删除），只多两项图里才有的
 *  意思：分屏打开、只看这一篇的邻居。未解析的节点只给"创建"——
 *  对一篇还不存在的笔记做"删除""历史版本"没有意义。 */

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 剪贴板不可用时静默失败，不打断操作
  }
}

function stemOf(path: string): string {
  return baseName(path).replace(/\.(md|markdown|mdx)$/i, "");
}

export function nodeMenu(id: string): MenuItem[] {
  if (id.startsWith("?")) {
    const name = id.slice(1);
    // 建完就打开，同样要先关掉图谱：它盖在编辑区上，不关等于没跳转
    return [
      {
        label: t("notes.graph.create"),
        run: () => {
          closeGraph();
          void createFromLink(name);
        },
      },
    ];
  }

  const root = workspace.vault;
  const path = root ? notePath(root, id) : id;
  return [
    {
      label: t("notes.graph.open"),
      run: () => {
        // 图谱是盖在编辑区上的一层：不关掉它，笔记打开了也看不见，
        // 用户看到的就是"点了没反应"
        closeGraph();
        void openPath(id);
      },
    },
    {
      label: t("notes.graph.openSplit"),
      run: () => {
        closeGraph();
        void openPath(id, 1, { split: true });
      },
    },
    {
      label: t("notes.graph.focusHere"),
      run: () => patchFilters({ focus: id, depth: filters().depth || 1 }),
    },
    { label: t("ctx.copyLink"), run: () => void copy(`[[${stemOf(id)}]]`) },
    { label: t("ctx.copyPath"), run: () => void copy(id) },
    { label: t("notes.tree.reveal"), run: () => void revealNoteFile(path) },
    { label: t("notes.tree.snapshots"), run: () => openSnapshots(path) },
    { label: t("notes.tree.trash"), danger: true, run: () => void trashNoteFile(path) },
  ];
}

export function GraphMenu(props: { x: number; y: number; id: string; onClose: () => void }) {
  return <TreeMenu x={props.x} y={props.y} items={nodeMenu(props.id)} onClose={props.onClose} />;
}
