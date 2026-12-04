import { leafOfTab } from "../store/tabs";
import { keepState, viewOf } from "./cache";

/** 把磁盘上的正文推进已挂载的编辑器。
 *
 *  改名改引用、外部编辑器保存、冲突时"载入磁盘"都会走到这里。
 *  用 dispatch 而不是 setState：撤销栈与光标都留着，用户能退回去。
 *  叶子正在显示别的标签时什么都不做——那份内容属于另一个标签。 */
export function applyDiskText(tabId: string, text: string): void {
  const leaf = leafOfTab(tabId);
  if (!leaf || leaf.active !== tabId) return;

  const view = viewOf(leaf.id);
  if (!view) return;

  const current = view.state.doc.toString();
  if (current === text) return;

  view.dispatch({ changes: { from: 0, to: current.length, insert: text } });
  keepState(tabId, view.state);
}
