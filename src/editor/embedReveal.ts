import { StateEffect, StateField } from "@codemirror/state";
import type { EditorState } from "@codemirror/state";

/** "把这一段嵌入的源码露出来"。
 *
 *  直观模式里 `![[…]]` 整段被换成了内容，没有地方可以改目标。图片靠弹窗解决，
 *  笔记嵌入没有表单可填，所以给它一条临时露出源码的路：右键「编辑嵌入」，
 *  源码在原位显示，改完把光标移走就恢复渲染。
 *
 *  只在这一段里露出，不切换视图、不重建文档——与 `openLineField` 同一个思路：
 *  编辑器状态里多记一个区间，装饰层看见它就跳过这一段。 */
export interface EmbedSpan {
  from: number;
  to: number;
}

export const revealEmbed = StateEffect.define<EmbedSpan>();

export const embedRevealField = StateField.define<EmbedSpan | null>({
  create: () => null,
  update(value, tr) {
    let next = value;
    if (next && tr.docChanged) {
      // 编辑期间区间跟着文本走；整段被删掉就收起
      const from = tr.changes.mapPos(next.from, 1);
      const to = tr.changes.mapPos(next.to, -1);
      next = to > from ? { from, to } : null;
    }

    for (const effect of tr.effects) if (effect.is(revealEmbed)) next = effect.value;

    // 光标离开这一段就恢复渲染：露出源码只是"改这一下"的临时状态
    if (next && tr.selection) {
      const head = tr.state.selection.main.head;
      if (head < next.from || head > next.to) next = null;
    }
    return next;
  },
});

/** 这一段现在是不是露着源码。 */
export function isRevealed(state: EditorState, from: number, to: number): boolean {
  const span = state.field(embedRevealField, false);
  return Boolean(span && from >= span.from && to <= span.to);
}
