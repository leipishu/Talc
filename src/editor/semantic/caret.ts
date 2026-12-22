import { syntaxTree } from "@codemirror/language";
import { EditorSelection, type EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { frontMatterRange } from "../frontMatterField";
import { lineModel, type LineModel } from "./inline";

/** 这些块里的换行、缩进与符号是内容本身，不参与行内语义处理。 */
const RAW_BLOCKS = new Set([
  "FencedCode",
  "CodeBlock",
  "HTMLBlock",
  "Table",
  "TableHeader",
  "TableRow",
  "TableDelimiter",
]);

/** 光标位置是否处在一个可以按行内语义处理的行里。 */
export function isPlainContext(state: EditorState, pos: number): boolean {
  const front = frontMatterRange(state);
  if (front && pos >= front.from && pos <= front.to) return false;
  const at = Math.max(0, Math.min(pos, state.doc.length));
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(at, 1);
  while (node) {
    if (RAW_BLOCKS.has(node.name)) return false;
    node = node.parent;
  }
  return true;
}

/** 一行里所有合法光标位置：每个可见字符的起点与终点。
 *  标记内部与块级前缀都不在其中。 */
export function canonicalSet(model: LineModel): number[] {
  const set = new Set<number>();
  for (const unit of model.units) {
    set.add(unit.from);
    set.add(unit.to);
  }
  if (set.size === 0) {
    set.add(model.prefixEnd);
    set.add(model.line.to);
  }
  return [...set].sort((a, b) => a - b);
}

/** 标记内部向内容一侧吸附：开标记向右、闭标记向左。 */
function snapFromHidden(model: LineModel, set: number[], pos: number): number | null {
  const hidden = model.hidden.find((range) => range.from <= pos && pos < range.to);
  if (!hidden) return null;
  const target = hidden.side === "open" ? hidden.to : hidden.from;
  const next = set.find((value) => value >= target);
  const prev = [...set].reverse().find((value) => value <= target);
  if (hidden.side === "open") return next ?? prev ?? null;
  return prev ?? next ?? null;
}

function nearestInSet(set: number[], pos: number): number {
  let prev: number | undefined;
  let next: number | undefined;
  for (const value of set) {
    if (value < pos) prev = value;
    else if (value > pos) {
      next = value;
      break;
    }
  }
  if (prev === undefined) return next ?? pos;
  if (next === undefined) return prev;
  return pos - prev <= next - pos ? prev : next;
}

/** 把任意源码位置吸附到最近的合法光标位置。 */
export function canonicalPos(state: EditorState, pos: number): number {
  const clamped = Math.max(0, Math.min(pos, state.doc.length));
  if (!isPlainContext(state, clamped)) return clamped;
  const line = state.doc.lineAt(clamped);
  const model = lineModel(state, line);
  const set = canonicalSet(model);
  if (set.includes(clamped)) return clamped;
  return snapFromHidden(model, set, clamped) ?? nearestInSet(set, clamped);
}

/** 选区端点一律规范化：视觉上选中的是内容，不是半截标记。 */
export function canonicalSelection(
  state: EditorState,
  selection: EditorSelection,
): EditorSelection {
  const ranges = selection.ranges.map((range) =>
    EditorSelection.range(canonicalPos(state, range.anchor), canonicalPos(state, range.head)),
  );
  return EditorSelection.create(ranges, selection.mainIndex);
}

/** 选区是否已经全部落在合法位置。 */
export function selectionIsCanonical(state: EditorState, selection: EditorSelection): boolean {
  return selection.ranges.every((range) => {
    const anchor = canonicalPos(state, range.anchor);
    const head = canonicalPos(state, range.head);
    return anchor === range.anchor && head === range.head;
  });
}

/** 当前位置在视觉字符边界上的序号：前面有多少个可见字符。 */
export function boundaryOf(model: LineModel, pos: number): number {
  let count = 0;
  for (const unit of model.units) {
    if (unit.to <= pos) count += 1;
  }
  return count;
}

/** 第 b 个视觉边界对应的源码位置。取左侧字符的格式（块首取右侧）。 */
export function posOfBoundary(model: LineModel, boundary: number): number {
  const units = model.units;
  if (units.length === 0) return model.line.to;
  if (boundary <= 0) return units[0].from;
  if (boundary >= units.length) return units[units.length - 1].to;
  return units[boundary - 1].to;
}

/** 左右移动一个可见字符。返回 null 表示已经到行边界，交给默认移动。 */
export function moveByCharacter(state: EditorState, pos: number, delta: number): number | null {
  if (!isPlainContext(state, pos)) return null;
  const line = state.doc.lineAt(pos);
  const model = lineModel(state, line);
  if (model.units.length === 0) return null;
  const current = boundaryOf(model, pos);
  const target = current + delta;
  if (target < 0 || target > model.units.length) return null;
  return posOfBoundary(model, target);
}

/** Home / End：落到行内第一个 / 最后一个可见字符的内侧。 */
export function lineEdge(state: EditorState, pos: number, edge: "start" | "end"): number | null {
  if (!isPlainContext(state, pos)) return null;
  const line = state.doc.lineAt(pos);
  const model = lineModel(state, line);
  if (model.units.length === 0) return line.to;
  return posOfBoundary(model, edge === "start" ? 0 : model.units.length);
}
