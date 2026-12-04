import { StateEffect, StateField } from "@codemirror/state";
import { EditorView, showTooltip } from "@codemirror/view";
import type { Tooltip } from "@codemirror/view";
import { runFormat } from "../../editor/format";
import { t } from "../../i18n";

/** 用户点了关闭之后，这个选区就别再弹了；选区一空就复位。 */
const hideBar = StateEffect.define<boolean>();

const barHidden = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    if (tr.state.selection.main.empty) return false;
    for (const effect of tr.effects) {
      if (effect.is(hideBar)) return effect.value;
    }
    return value;
  },
});

/** 用 `[[]]` 包住选区：笔记里最常用的是双链，不是外链。 */
function wrap(view: EditorView, before: string, after: string): void {
  const range = view.state.selection.main;
  const text = view.state.sliceDoc(range.from, range.to);
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: `${before}${text}${after}` },
    selection: {
      anchor: range.from + before.length,
      head: range.from + before.length + text.length,
    },
  });
}

function button(label: string, title: string, run: () => void): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "nselbar__btn";
  el.textContent = label;
  el.title = title;
  el.setAttribute("aria-label", title);
  // mousedown 就处理并阻止默认行为，否则点按钮会先让编辑器失焦、选区没了
  el.addEventListener("mousedown", (event) => {
    event.preventDefault();
    run();
  });
  return el;
}

/** 选中一段文字后浮出的小工具条。位置交给 CodeMirror 算——
 *  滚动、换行、软键盘都不用自己跟着调。 */
export const selectionBar = [
  barHidden,
  showTooltip.compute([barHidden, "selection"], (state): Tooltip | null => {
    if (state.field(barHidden)) return null;
    const range = state.selection.main;
    if (range.empty || range.to - range.from > 600) return null;

    return {
      pos: range.from,
      above: true,
      create: (view) => {
        const dom = document.createElement("div");
        dom.className = "nselbar";
        dom.append(
          button("B", t("fmt.bold"), () => runFormat(view, "bold")),
          button("I", t("fmt.italic"), () => runFormat(view, "italic")),
          button("</>", t("fmt.code"), () => runFormat(view, "code")),
          button("[[ ]]", t("notes.sel.link"), () => wrap(view, "[[", "]]")),
          button("×", t("notes.sel.close"), () => view.dispatch({ effects: hideBar.of(true) })),
        );
        return { dom };
      },
    };
  }),
];
