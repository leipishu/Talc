import { EditorView } from "@codemirror/view";
import { extKindOf, type ExtKind } from "../ext/blockSource";
import { openExtEditor } from "../ui/ext/store";
import { fenceAt, mathRangeAt } from "./extBlocks";

interface BlockTarget {
  kind: ExtKind;
  from: number;
  to: number;
}

/** 点击的 widget 对应文档里哪一块：先按语法树找围栏，再退到 `$$` 块。 */
function targetAt(view: EditorView, pos: number): BlockTarget | null {
  const node = fenceAt(view, pos);
  if (node) {
    const kind = extKindOf(view.state.doc.lineAt(node.from).text);
    return kind ? { kind, from: node.from, to: node.to } : null;
  }
  const block = mathRangeAt(view.state, pos);
  return block ? { kind: "math", from: block.from, to: block.to } : null;
}

/** 点编辑器里的公式 / 图表 / 白板块 → 打开可视化编辑器。
 *  区间在点击这一刻重新算，块前面的文字改过也不会错位。 */
export const extBlockClick = EditorView.domEventHandlers({
  mousedown(event, view) {
    const target = event.target;
    // Mermaid / 白板里点到的可能是 SVG 元素，不是 HTMLElement
    if (!(target instanceof Element)) return false;
    const host = target.closest<HTMLElement>("[data-ext-block]");
    if (!host) return false;

    const block = targetAt(view, view.posAtDOM(host));
    if (!block) return false;

    event.preventDefault();
    const action = target.closest<HTMLElement>("[data-ext-open]")?.dataset.extOpen;
    const { kind, from, to } = block;
    openExtEditor({
      kind,
      source: view.state.sliceDoc(from, to),
      initialMode: action === "source" ? "source" : "visual",
      apply: (next) => {
        view.dispatch({
          changes: { from, to, insert: next },
          selection: { anchor: from + next.length },
        });
        view.focus();
      },
    });
    return true;
  },
});
