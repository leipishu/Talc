import { collectLeaves } from "../../layout/layoutTree";
import type { LeafNode } from "../../layout/layoutTree";
import { workspace } from "../store/workspace";
import { keepState, viewOf } from "./cache";
import { diskTextSpec, type DiskTextOptions } from "./diskSpec";

export type { DiskTextOptions } from "./diskSpec";

/** 正在显示这一篇的叶子。用布局树直接找，不经过 `store/tabs`——
 *  那边要调本模块把正文推进编辑器，互相 import 会绕成环。 */
function leafShowing(tabId: string): LeafNode | null {
  return collectLeaves(workspace.layout).find((leaf) => leaf.active === tabId) ?? null;
}

/** 把磁盘上的正文推进已挂载的编辑器。
 *
 *  改名改引用、外部编辑器保存、冲突时"载入磁盘"都会走到这里。
 *  用 dispatch 而不是 setState：撤销栈与光标都留着（除非调用方显式关掉入栈）。
 *  叶子正在显示别的标签时什么都不做——那份内容属于另一个标签。 */
export function applyDiskText(tabId: string, text: string, options: DiskTextOptions = {}): void {
  const leaf = leafShowing(tabId);
  if (!leaf) return;

  const view = viewOf(leaf.id);
  if (!view) return;

  const current = view.state.doc.toString();
  if (current === text) return;

  view.dispatch(diskTextSpec(current, text, options.addToHistory !== false));
  keepState(tabId, view.state);
}
