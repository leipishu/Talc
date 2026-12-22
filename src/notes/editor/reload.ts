import { collectLeaves } from "../../layout/layoutTree";
import type { LeafNode } from "../../layout/layoutTree";
import { FRONT_MATTER_WRITE } from "../../doc/frontMatterWrite";
import { workspace } from "../store/workspace";
import { keepState, viewOf } from "./cache";

/** 正在显示这一篇的叶子。用布局树直接找，不经过 `store/tabs`——
 *  那边要调本模块把正文推进编辑器，互相 import 会绕成环。 */
function leafShowing(tabId: string): LeafNode | null {
  return collectLeaves(workspace.layout).find((leaf) => leaf.active === tabId) ?? null;
}

/** 把磁盘上的正文推进已挂载的编辑器。
 *
 *  改名改引用、外部编辑器保存、冲突时"载入磁盘"都会走到这里。
 *  用 dispatch 而不是 setState：撤销栈与光标都留着，用户能退回去。
 *  叶子正在显示别的标签时什么都不做——那份内容属于另一个标签。 */
export function applyDiskText(tabId: string, text: string): void {
  const leaf = leafShowing(tabId);
  if (!leaf) return;

  const view = viewOf(leaf.id);
  if (!view) return;

  const current = view.state.doc.toString();
  if (current === text) return;

  // 磁盘上的版本可能改了 front-matter：程序化整篇替换，走保护的白名单
  view.dispatch({
    changes: { from: 0, to: current.length, insert: text },
    userEvent: FRONT_MATTER_WRITE,
  });
  keepState(tabId, view.state);
}
