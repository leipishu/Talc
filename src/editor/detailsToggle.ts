import { Decoration, WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import { foldEffect, foldedRanges, unfoldEffect } from "@codemirror/language";
import type { EditorState, Range } from "@codemirror/state";
import { t } from "../i18n";

/** `<details>` 的折叠三角。
 *
 *  直观模式里标签是收起的，折叠块看起来只是一行摘要 + 一段正文，
 *  没有任何"这里能点"的线索。摘要行的 `<summary>` 标签正好可以换成三角：
 *  点它折叠 / 展开正文，与预览里的 `<details>` 同一个动作。
 *
 *  用"替换标签"而不是另插 widget：标签本身是零宽替换，旁边再插点状 widget
 *  会落在替换区间的边界上，渲染不稳。 */

export function summaryToggle(
  state: EditorState,
  line: { from: number; text: string },
  tagEnd: number,
): Range<Decoration> | null {
  const end = line.from + line.text.length;
  const close = state.doc.toString().indexOf("</details>", end);
  if (close < 0) return null;
  const to = state.doc.lineAt(close).from;
  if (to <= end) return null;
  return Decoration.replace({ widget: new DetailsToggle(end, to) }).range(
    tagEnd - "<summary>".length,
    tagEnd,
  );
}

class DetailsToggle extends WidgetType {
  constructor(
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
  }

  override eq(other: DetailsToggle): boolean {
    return other.from === this.from && other.to === this.to;
  }

  override toDOM(view: EditorView): HTMLElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = folded(view.state, this.from, this.to) ? "▸" : "▾";
    button.title = t("editor.html.fold");
    button.style.cssText =
      "background:none;border:0;padding:0 7px 0 0;color:var(--text-3);font-size:14px;line-height:1;cursor:pointer;vertical-align:middle";
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", (event) => {
      event.preventDefault();
      const hit = folded(view.state, this.from, this.to);
      view.dispatch({
        effects: hit
          ? unfoldEffect.of({ from: this.from, to: this.to })
          : foldEffect.of({ from: this.from, to: this.to }),
      });
    });
    return button;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

function folded(state: EditorState, from: number, to: number): boolean {
  let hit = false;
  foldedRanges(state).between(from, to, () => {
    hit = true;
  });
  return hit;
}
