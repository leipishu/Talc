import { normalizeEol } from "../../doc/eol";
import { relativeOf } from "../fs";
import { readNote } from "../fs";
import { setTabSaved } from "../store/tabs";
import { workspace } from "../store/workspace";

/** 外部写入之后把打开着的干净标签同步到磁盘版本。
 *
 *  替换、改名联动都是"后端直接改文件"，编辑器里那份正文不会自己变。
 *  脏标签不动：用户手里的字比磁盘新，交给冲突流程。 */
export async function refreshTabs(paths: string[]): Promise<void> {
  const root = workspace.vault;
  if (!root || paths.length === 0) return;
  const touched = new Set(paths.map((path) => path.replace(/\\/g, "/")));
  // 编辑器重载模块按需加载：它的运行期依赖 @codemirror/state（约 16KB gzip），
  // 不能因为改名/替换的同步入口把它带进笔记首屏的静态闭包。
  const { applyDiskText } = await import("../editor/reload");

  for (const tab of Object.values(workspace.tabs)) {
    if (!tab.path || tab.dirty) continue;
    if (!touched.has(relativeOf(root, tab.path))) continue;
    try {
      const text = normalizeEol(tab.path, await readNote(root, tab.path));
      setTabSaved(tab.id, text);
      applyDiskText(tab.id, text);
    } catch {
      // 读不到就留着，下一轮补读会处理
    }
  }
}

/** 编辑器里有未保存改动的库内相对路径。
 *  改名联动与替换都不能写这些文件：用户手里的字比磁盘新。 */
export function dirtyPaths(): string[] {
  const root = workspace.vault;
  if (!root) return [];
  return Object.values(workspace.tabs)
    .filter((tab) => tab.dirty && tab.path)
    .map((tab) => relativeOf(root, tab.path ?? ""));
}
