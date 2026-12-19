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
const HORIZONTAL_STEP = 26;

function insideDrag(block: Block, drag: Block): boolean {
  return block.from === drag.from || (block.from >= drag.from && block.to <= drag.to);
}

function afterBlock(view: EditorView, block: Block): number {
  return block.to < view.state.doc.length ? block.to + 1 : block.to;
}

/** 插入位置之前最近的一条同级列表项。
 *  遇到空行或非列表正文就停——跨过段落去嵌套上一段列表没有意义。 */
function previousItem(view: EditorView, pos: number, drag: DragInfo): SyntaxNode | null {
  const { state } = view;
  if (pos <= 0) return null;
  let number = state.doc.lineAt(Math.min(pos - 1, state.doc.length)).number;
  while (number >= 1) {
    const line = state.doc.line(number);
    if (line.from >= drag.from && line.from <= drag.to) {
      number = state.doc.lineAt(drag.from).number - 1;
      continue;
    }
    if (!line.text.trim()) return null;
    const item = itemAt(state, line.to);
    if (!item) return null;
    const block = blockOf(state, item);
    if (block.from >= drag.from && block.from <= drag.to) {
      number = state.doc.lineAt(block.from).number - 1;
      continue;
    }
    return item.parent?.name === drag.kind ? item : null;
  }
  return null;
}

/** 指针落在列表外（空白行 / 紧邻正文）时，贴到上一条列表项后面。 */
function fallbackTarget(view: EditorView, pos: number, drag: DragInfo): { pos: number } | null {
  const { state } = view;
  const line = state.doc.lineAt(pos);
  if (line.number <= 1) return null;
  const prevLine = state.doc.line(line.number - 1);
  const prev = itemAt(state, prevLine.to);
  if (!prev || prev.parent?.name !== drag.kind) return null;
  const block = blockOf(state, prev);
  if (insideDrag(block, drag)) return null;
  return { pos: afterBlock(view, block) };
}

/** 目标行自身的排版矩形；落点洞挂在行首时 lineBlockAt 会先撞上它，往行尾再问一次。 */
function lineInfo(
  view: EditorView,
  line: { from: number; to: number },
): { top: number; bottom: number } {
  const first = view.lineBlockAt(line.from);
  if (line.to > line.from && first.from === first.to) return view.lineBlockAt(line.to);
  return first;
}

/** 纵向落点：指针落在哪一条上、插在它前面还是后面；落在自己身上保持原位。 */
function verticalTarget(
  view: EditorView,
  x: number,
  y: number,
  drag: DragInfo,
): { pos: number } | null {
  const { state } = view;
  // 文末的落点洞在视口边界外，精确模式会返回 null；退一步用非精确坐标，
  // 否则指针压在洞上时落点会瞬间消失、布局回弹，来回抖。
  const pos = view.posAtCoords({ x, y }) ?? view.posAtCoords({ x, y }, false);
  if (pos === null) return null;
  const item = itemAt(state, pos);
  if (!item) return fallbackTarget(view, pos, drag);

  const block = blockOf(state, item);
  if (insideDrag(block, drag)) return { pos: drag.from };
  if (item.parent?.name !== drag.kind) return null;

  const line = state.doc.lineAt(pos);
  // 用高度图而不是 DOM 矩形：拖动预览的 FLIP 动画会给行加 transform，
  // 视觉位置会变，落点判定必须始终基于排版位置。
  const info = lineInfo(view, line);
  const mid = view.documentTop + (info.top + info.bottom) / 2;
  return { pos: y < mid ? block.from : afterBlock(view, block) };
}

function hintOf(depth: number): string {
  return depth === 0
    ? t("editor.list.topLevel")
    : t("editor.list.nestLevel", { level: String(depth + 1) });
}

/** 算一次落点：横向位移决定目标层级，但最多只能缩进到前一条的下一级。 */
export function computeDrop(
  view: EditorView,
  x: number,
  y: number,
  drag: DragInfo,
): ListDrop | null {
  const vertical = verticalTarget(view, x, y, drag);
  if (!vertical) return null;
  const unit = drag.unit || indentUnit(drag.kind);
  const start = indentLevel(drag.indent, unit);
  const delta = Math.round((x - drag.startX) / HORIZONTAL_STEP);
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
