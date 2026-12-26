import { relativeTo } from "./paths";

/** 改名联动引用时只需要标签的路径与脏标记。 */
export interface LinkTab {
  path: string | null;
  dirty: boolean;
}

/** 传给索引改名的跳过列表：编辑器里有未保存修改的文件不改写（与笔记模式同口径）。 */
export function dirtyRelPaths(tabs: readonly LinkTab[], root: string): string[] {
  const out: string[] = [];
  for (const tab of tabs) {
    if (!tab.dirty || !tab.path) continue;
    const rel = relativeTo(root, tab.path);
    // relativeTo 对根外路径原样返回：跳过，不把绝对路径当相对路径发给索引
    if (rel === tab.path) continue;
    out.push(rel);
  }
  return out;
}
