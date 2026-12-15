/** 列表拖动落点：纵向定插入位置，横向拖动定嵌套层级。 */

import type { EditorView } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { t } from "../i18n";
import { blockOf, indentFor, indentLevel, indentOf, indentUnit, itemAt } from "./listOrder";
import type { Block } from "./listOrder";

export interface DragInfo extends Block {
  kind: string;
  indent: string;
  unit: string;
  startX: number;
}

export interface ListDrop {
  pos: number;
  depth: number;
  indent: string;
  hint: string;
  indentPx: number;
}

const LEVEL_PX = 22;

function insideDrag(block: Block, drag: Block): boolean {
  return block.from === drag.from || (block.from >= drag.from && block.to <= drag.to);
}

function after(view: EditorView, block: Block): number {
  return block.to < view.state.doc.length ? block.to + 1 : block.to;
}

/** 插入位置之前最近的一个条目（跳过空行与正在拖动的块）。 */
function previousItem(view: EditorView, pos: number, drag: DragInfo): SyntaxNode | null {
  const { state } = view;
  if (pos <= 0) return null;
  const last = state.doc.lineAt(Math.min(pos - 1, state.doc.length)).number;
  for (let number = last; number >= 1; number--) {
    const line = state.doc.line(number);
    if (!line.text.trim()) continue;
    const item = itemAt(state, line.to);
    if (!item) continue;
    const block = blockOf(state, item);
    if (insideDrag(block, drag)) continue;
    return item;
  }
  return null;
}

/** 纵向落点：指针落在哪一条上、插在它前面还是后面；落在自己身上保持原位。 */
function verticalTarget(
  view: EditorView,
  x: number,
  y: number,
  drag: DragInfo,
): { pos: number } | null {
  const { state } = view;
  const pos = view.posAtCoords({ x, y });
  if (pos === null) return null;
  const item = itemAt(state, pos);
  if (!item) {
    const line = state.doc.lineAt(pos);
    if (line.number <= 1) return null;
    const prev = itemAt(state, state.doc.line(line.number - 1).to);
    if (!prev || prev.parent?.name !== drag.kind) return null;
    const block = blockOf(state, prev);
    if (insideDrag(block, drag)) return null;
    return { pos: after(view, block) };
  }

  const block = blockOf(state, item);
  if (insideDrag(block, drag)) {
    return block.from === drag.from ? { pos: drag.from } : null;
  }
  if (item.parent?.name !== drag.kind) return null;
  const line = state.doc.lineAt(pos);
  const rect = view.coordsAtPos(line.from);
  const before = !rect || y < (rect.top + rect.bottom) / 2;
  return { pos: before ? block.from : after(view, block) };
}

function hintOf(depth: number): string {
  return depth === 0
    ? t("editor.list.topLevel")
    : t("editor.list.nestLevel", { level: String(depth + 1) });
}

/** 算一次落点：横向位移决定目标层级，但最多只能缩进到前一条的下一级。 */
export function computeDrop(
  view: EditorView,
  event: PointerEvent,
  drag: DragInfo,
): ListDrop | null {
  const vertical = verticalTarget(view, event.clientX, event.clientY, drag);
  if (!vertical) return null;
  const unit = drag.unit || indentUnit(drag.kind);
  const start = indentLevel(drag.indent, unit);
  const delta = Math.round((event.clientX - drag.startX) / 26);
  const previous = previousItem(view, vertical.pos, drag);
  const max = previous ? indentLevel(indentOf(view.state, previous), unit) + 1 : 0;
  const depth = Math.max(0, Math.min(start + delta, max));
  return {
    pos: vertical.pos,
    depth,
    indent: indentFor(depth, unit),
    hint: hintOf(depth),
    indentPx: depth * LEVEL_PX,
  };
}
