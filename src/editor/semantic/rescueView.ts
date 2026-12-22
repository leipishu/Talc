/** 救援解析出来的强调 / 删除线在编辑器里的装饰。
 *
 *  语法树没有这些节点，`livePreview` 不会给它们上样式、也不会收起 `**` / `~~`；
 *  这里从行模型里取 `rescued` 区间补上：内容套 `cm-strong` / `cm-em` / `cm-strike`，
 *  标记在直观模式收起、混合模式压暗。只算视口内的行，跟着文档与视口变化重算。 */

import { syntaxTree } from "@codemirror/language";
import type { Range } from "@codemirror/state";
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from "@codemirror/view";
import { HIDE, markOf } from "../deco";
import type { PreviewLevel } from "../marks";
import { lineModel } from "./inline";

const CLASS: Record<string, string> = {
  strong: "cm-strong",
  em: "cm-em",
  strike: "cm-strike",
};

function build(view: EditorView, level: PreviewLevel): DecorationSet {
  const out: Range<Decoration>[] = [];
  const { state } = view;
  const first = state.doc.lineAt(view.viewport.from).number;
  const last = state.doc.lineAt(view.viewport.to).number;
  const hide = level === "wysiwyg";
  for (let number = first; number <= last; number += 1) {
    const model = lineModel(state, state.doc.line(number));
    for (const mark of model.marks) {
      if (!mark.rescued) continue;
      const cls = CLASS[mark.kind];
      if (!cls) continue;
      if (mark.contentTo > mark.contentFrom) {
        out.push(markOf(cls).range(mark.contentFrom, mark.contentTo));
      }
      const markers: [number, number][] = [
        [mark.openFrom, mark.openTo],
        [mark.closeFrom, mark.closeTo],
      ];
      for (const [from, to] of markers) {
        if (to <= from) continue;
        out.push(hide ? HIDE.range(from, to) : markOf("cm-mark-dim").range(from, to));
      }
    }
  }
  return Decoration.set(out, true);
}

export function rescueView(level: PreviewLevel) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = build(view, level);
      }

      update(update: ViewUpdate): void {
        const grew = syntaxTree(update.state) !== syntaxTree(update.startState);
        if (update.docChanged || update.viewportChanged || grew) {
          this.decorations = build(update.view, level);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}
