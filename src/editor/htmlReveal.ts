import { StateEffect, StateField } from "@codemirror/state";
import type { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";

/** "把这一块 HTML 的源码露出来"。
 *
 *  直观模式里标签是收起的：`<b>粗</b>` 看起来就是"粗"，`<table>` 是一张表。
 *  那样好看，但**没法改**——光标点进去也落不到标签上。所以给它一条和嵌入
 *  一样的路：点一下这块 HTML 的内容，源码在原位露出来（标签压暗），
 *  改完把光标移走就恢复渲染。
 *
 *  混合模式不需要它：那边标签本来就看得见，直接改。
 *
 *  只记一个区间，不切换视图、不重建文档——与 `embedRevealField` 同一个思路。 */
export interface HtmlSpan {
  from: number;
  to: number;
}

export const revealHtml = StateEffect.define<HtmlSpan>();

export const htmlRevealField = StateField.define<HtmlSpan | null>({
  create: () => null,
  update(value, tr) {
    let next = value;
    if (next && tr.docChanged) {
      const from = tr.changes.mapPos(next.from, 1);
      const to = tr.changes.mapPos(next.to, -1);
      next = to > from ? { from, to } : null;
    }

    for (const effect of tr.effects) if (effect.is(revealHtml)) next = effect.value;

    // 光标离开这一段就恢复渲染：露出源码只是"改这一下"的临时状态
    if (next && tr.selection) {
      const head = tr.state.selection.main.head;
      if (head < next.from || head > next.to) next = null;
    }
    return next;
  },
});

/** 这一段现在是不是露着源码。 */
export function isHtmlRevealed(state: EditorState, from: number, to: number): boolean {
  const span = state.field(htmlRevealField, false);
  return Boolean(span && from >= span.from && to <= span.to);
}

/** 光标所在的那一块 HTML。行内标签没有独立的块，向上找最近的 HTMLBlock；
 *  不在 HTML 块里就返回 null。 */
export function htmlBlockAt(state: EditorState, pos: number): HtmlSpan | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (node.name === "HTMLBlock") return { from: node.from, to: node.to };
    node = node.parent;
  }
  return null;
}
