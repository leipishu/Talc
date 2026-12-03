import { StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";

/** front-matter 由属性面板负责编辑，正文里整块折起来，不在两处重复显示。 */

class EmptyWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-fm-hidden";
    return span;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

export function frontMatterRange(state: EditorState): { from: number; to: number } | null {
  if (state.doc.lines < 3) return null;
  if (state.doc.line(1).text.trim() !== "---") return null;
  // front-matter 只有几十行；首行是 `---` 但 200 行内没有收尾的，
  // 那它其实是正文里的分割线，不是元数据块。别为它扫完整篇。
  const limit = Math.min(state.doc.lines, 200);
  for (let i = 2; i <= limit; i++) {
    if (state.doc.line(i).text.trim() === "---") {
      return { from: state.doc.line(1).from, to: state.doc.line(i).to };
    }
  }
  return null;
}

function buildFrontMatter(state: EditorState): DecorationSet {
  const range = frontMatterRange(state);
  if (!range) return Decoration.none;
  return Decoration.set([
    Decoration.replace({ block: true, widget: new EmptyWidget() }).range(range.from, range.to),
  ]);
}

export const frontMatterField: StateField<DecorationSet> = StateField.define<DecorationSet>({
  create: buildFrontMatter,
  update(value, tr) {
    if (!tr.docChanged) return value;
    const before = frontMatterRange(tr.startState);
    // 原来没有元数据块：只有第 1 行附近可能出现新的 `---`，其余改动一律不必重扫
    if (!before) {
      let nearStart = false;
      tr.changes.iterChangedRanges((fromA) => {
        if (fromA <= 4) nearStart = true;
      });
      return nearStart ? buildFrontMatter(tr.state) : value;
    }
    // 改动落在块之后：位置跟着位移即可，不必重新判断边界
    let touched = false;
    tr.changes.iterChangedRanges((fromA) => {
      if (fromA <= before.to) touched = true;
    });
    return touched ? buildFrontMatter(tr.state) : value.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});
