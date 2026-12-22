import { StateField, type EditorState, type Text } from "@codemirror/state";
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

/** 一段 front-matter 在文档里的位置。`closing` 是收尾 `---` 所在的行号，
 *  用来判断它后面还有没有正文。 */
export interface FrontMatterSpan {
  from: number;
  to: number;
  closing: number;
}

/** 按文档本身找 front-matter：事务过滤器手里只有 `Text`，没有 `EditorState`。 */
export function frontMatterIn(doc: Text): FrontMatterSpan | null {
  if (doc.lines < 3) return null;
  if (doc.line(1).text.trim() !== "---") return null;
  // front-matter 只有几十行；首行是 `---` 但 200 行内没有收尾的，
  // 那它其实是正文里的分割线，不是元数据块。别为它扫完整篇。
  const limit = Math.min(doc.lines, 200);
  for (let i = 2; i <= limit; i++) {
    if (doc.line(i).text.trim() === "---") {
      return { from: doc.line(1).from, to: doc.line(i).to, closing: i };
    }
  }
  return null;
}

export function frontMatterRange(state: EditorState): FrontMatterSpan | null {
  return frontMatterIn(state.doc);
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
