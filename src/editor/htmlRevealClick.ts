import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { htmlBlockAt, isHtmlRevealed, revealHtml } from "./htmlReveal";

/** 直观模式下点 HTML 块 → 就地露出源码。
 *
 *  收起标签是为了好看，但"看不见就改不了"。点一下内容，这一块的标签回来
 *  （压暗），光标移走又收起——和嵌入卡片的"编辑嵌入"是同一条规则。
 *  点表格 widget 不触发：它自己的单元格编辑优先，改源码用表格上的"源码"胶囊。 */
export function htmlRevealClick(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey) return false;
      if ((event.target as HTMLElement | null)?.closest(".cm-table-wrap")) return false;
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos == null) return false;
      const block = htmlBlockAt(view.state, pos);
      if (!block) return false;
      if (isHtmlRevealed(view.state, block.from, block.to)) return false;
      view.dispatch({ effects: revealHtml.of(block) });
      // 不拦默认行为：光标照常落在点到的位置
      return false;
    },
  });
}
