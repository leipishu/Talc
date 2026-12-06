import { EditorView } from "@codemirror/view";
import { extKindOf, type ExtKind } from "../ext/blockSource";
import { t, type MessageKey } from "../i18n";
import { openCustomMenu, type MenuItem } from "../ui/shell/menu";
import { openExtEditor } from "../ui/ext/store";
import { fenceAt, mathRangeAt } from "./extBlocks";

interface BlockTarget {
  kind: ExtKind;
  from: number;
  to: number;
}

const TITLES: Record<ExtKind, MessageKey> = {
  math: "ext.title.math",
  mermaid: "ext.title.mermaid",
  canvas: "ext.title.canvas",
};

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

function openBlock(view: EditorView, block: BlockTarget, mode: "visual" | "source"): void {
  const { kind, from, to } = block;
  openExtEditor({
    kind,
    source: view.state.sliceDoc(from, to),
    initialMode: mode,
    apply: (next) => {
      view.dispatch({
        changes: { from, to, insert: next },
        selection: { anchor: from + next.length },
      });
      view.focus();
    },
  });
}

/** 删块时顺手带走一个换行，避免留下两条空行。 */
function removeBlock(view: EditorView, from: number, to: number): void {
  const doc = view.state.doc;
  const end = to < doc.length && doc.sliceString(to, to + 1) === "\n" ? to + 1 : to;
  view.dispatch({ changes: { from, to: end, insert: "" }, selection: { anchor: from } });
  view.focus();
}

/** 点编辑器里的公式 / 图表 / 白板块 → 打开可视化编辑器。
 *  区间在点击这一刻重新算，块前面的文字改过也不会错位。 */
export const extBlockClick = EditorView.domEventHandlers({
  mousedown(event, view) {
    // 右键交给 contextmenu；否则右击会先被这里当成"打开编辑器"
    if (event.button !== 0) return false;
    const target = event.target;
    // Mermaid / 白板里点到的可能是 SVG 元素，不是 HTMLElement
    if (!(target instanceof Element)) return false;
    const host = target.closest<HTMLElement>("[data-ext-block]");
    if (!host) return false;

    const block = targetAt(view, view.posAtDOM(host));
    if (!block) return false;

    event.preventDefault();
    const action = target.closest<HTMLElement>("[data-ext-open]")?.dataset.extOpen;
    openBlock(view, block, action === "source" ? "source" : "visual");
    return true;
  },

  contextmenu(event, view) {
    const target = event.target;
    if (!(target instanceof Element)) return false;
    const host = target.closest<HTMLElement>("[data-ext-block]");
    if (!host) return false;
    const block = targetAt(view, view.posAtDOM(host));
    if (!block) return false;

    event.preventDefault();
    event.stopPropagation();
    const items: MenuItem[] = [
      { label: t("ext.block.visual"), run: () => openBlock(view, block, "visual") },
    ];
    if (block.kind !== "canvas") {
      items.push({ label: t("ext.block.source"), run: () => openBlock(view, block, "source") });
    }
    items.push({
      label: t("ctx.deleteBlock"),
      danger: true,
      run: () => removeBlock(view, block.from, block.to),
    });

    openCustomMenu({
      x: event.clientX,
      y: event.clientY,
      title: t(TITLES[block.kind]),
      items,
    });
    return true;
  },
});
