import type { Article } from "../../ipc";

/** 行高必须与 CSS 的 `.art-item` / `.art-group` 一致（panels.css）；
 *  虚拟滚动的位移、可见区间与总高度全靠它换算。 */
export const ROW = 28;

export interface LibraryGroup {
  id: string;
  label: string;
  items: Article[];
}

export type LibraryRow =
  | { kind: "group"; id: string; label: string; count: number; open: boolean }
  | { kind: "article"; article: Article };

/** 分组拍平成一列：分组头自己占一行，收起的组只留那一行。
 *
 *  文章库原来按组全量铺开，几千篇时首屏要为全部节点付钱。拍平之后
 *  交给 `useVirtual` 只渲染可视区，分组头也就自然成了"可折叠的目录行"。 */
export function flattenLibrary(groups: LibraryGroup[], closed: Set<string>): LibraryRow[] {
  const out: LibraryRow[] = [];
  for (const group of groups) {
    if (group.items.length === 0) continue;
    const open = !closed.has(group.id);
    out.push({ kind: "group", id: group.id, label: group.label, count: group.items.length, open });
    if (!open) continue;
    for (const article of group.items) out.push({ kind: "article", article });
  }
  return out;
}
