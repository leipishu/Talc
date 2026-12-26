import { samePath } from "../paths";

/** 改名 / 移动后需要跟着换路径的最小标签形状。 */
export interface PathTab {
  path: string | null;
}

/** 把指向旧路径的标签全部改到新路径（纯函数，便于单测）。
 *  返回新数组；没有命中时元素保持原引用，调用方可用引用比较判断是否需要写回。 */
export function retargetTabs<T extends PathTab>(tabs: T[], from: string, to: string | null): T[] {
  return tabs.map((tab) => (samePath(tab.path, from) ? { ...tab, path: to } : tab));
}
