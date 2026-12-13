import { currentMode, focusPane, paneTab, sessionOf, states, tabById, docKey } from "../modes";
import type { ModeId } from "../modes/types";

/** 一次导出针对的那一篇。**只认编辑器缓冲**，不读磁盘：
 *  用户刚敲的字必须能导出，而"导出的是磁盘上的旧版本"是最难排查的一类 bug。 */
export interface ExportTarget {
  path: string;
  text: string;
  root: string | null;
  title: string;
}

function titleOf(name: string): string {
  return name.replace(/\.mdx?$/i, "");
}

export function targetOf(mode: ModeId, tabId: string): ExportTarget | null {
  const tab = tabById(mode, tabId);
  if (!tab || !tab.path || tab.virtual) return null;
  const live = states.get(docKey(mode, tabId))?.doc.toString();
  return {
    path: tab.path,
    text: live ?? tab.text,
    root: sessionOf(mode).root,
    title: titleOf(tab.path.split(/[\\/]/).pop() ?? tab.path),
  };
}

/** 焦点栏当前那一篇。顶栏按钮与快捷键都走它。 */
export function focusedTarget(): ExportTarget | null {
  const mode = currentMode();
  if (!mode) return null;
  return targetOf(mode, paneTab(mode, focusPane(mode)));
}

/** 侧栏菜单用：这个路径是不是正开在某个标签里。
 *  没打开就没有"当前缓冲"可言，菜单项置灰而不是偷偷去读盘。 */
export function openTargetOf(path: string): ExportTarget | null {
  const mode = currentMode();
  if (!mode) return null;
  const tab = sessionOf(mode).tabs.find((item) => item.path === path && !item.virtual);
  return tab ? targetOf(mode, tab.id) : null;
}
