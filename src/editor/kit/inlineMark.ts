/** 行内格式的模型：把一行的标记符号摘掉，只留"可编辑字符 + 每个字符带哪些格式"。
 *
 *  支持同一段文字同时带多种格式（粗体 + 斜体 + 删除线任意重叠）；
 *  行内代码独占，不能与强调格式互相嵌套。选区操作统一变成"把这些字符的
 *  某个格式设为开 / 关"，再交给 `inlineValidate.ts` 重新序列化成干净 Markdown。 */

import type { EditorState, Line } from "@codemirror/state";
import { t, type MessageKey } from "../../i18n";
import { boundaryOf } from "../semantic/caret";
import { lineModel, type LineModel, type Unit } from "../semantic/inline";
import { serializeLine } from "./inlineValidate";

export type MarkId = "bold" | "italic" | "strike" | "code";

export interface MarkSpec {
  before: string;
  after: string;
  /** 空选区时插进去、并选中的占位文字词条键（跟随界面语言，不把中文写进英文用户的正文） */
  placeholderKey: MessageKey;
}

export const MARKS: Record<MarkId, MarkSpec> = {
  bold: { before: "**", after: "**", placeholderKey: "editor.placeholder.bold" },
  italic: { before: "*", after: "*", placeholderKey: "editor.placeholder.italic" },
  strike: { before: "~~", after: "~~", placeholderKey: "editor.placeholder.strike" },
  code: { before: "`", after: "`", placeholderKey: "editor.placeholder.code" },
};

/** 空选区套格式时插入的占位文字：按当前界面语言取词条。 */
export function markPlaceholder(id: MarkId): string {
  return t(MARKS[id].placeholderKey);
}

export interface Plan {
  changes: { from: number; to: number; insert: string }[];
  selection: { anchor: number; head: number };
}

const EMPHASIS: MarkId[] = ["bold", "italic", "strike"];

function isAuto(unit: Unit): boolean {
  return unit.marks.some((mark) => mark.kind === "autolink");
}

function isSpaceUnit(state: EditorState, unit: Unit): boolean {
  return state.sliceDoc(unit.from, unit.to).trim().length === 0;
}

/** 一个可见字符当前生效的格式。代码内部的字符只算代码，不继承外层强调。 */
function effectiveMarks(unit: Unit): Set<MarkId> {
  const set = new Set<MarkId>();
  if (unit.marks.some((mark) => mark.kind === "code")) {
    set.add("code");
    return set;
  }
  for (const mark of unit.marks) {
    if (mark.kind === "strong") set.add("bold");
    else if (mark.kind === "em") set.add("italic");
    else if (mark.kind === "strike") set.add("strike");
  }
  return set;
}

function trimUnits(
  state: EditorState,
  model: LineModel,
  start: number,
  end: number,
): [number, number] {
  let from = start;
  let to = end;
  const units = model.units;
  while (from < to && units[from] && isSpaceUnit(state, units[from])) from += 1;
  while (to > from && units[to - 1] && isSpaceUnit(state, units[to - 1])) to -= 1;
  return [from, to];
}

function trimMarkRun(
  state: EditorState,
  model: LineModel,
  sets: Set<MarkId>[],
  run: { id: MarkId; start: number; end: number },
): void {
  const { id, start, end } = run;
  let from = start;
  let to = end;
  while (from < to) {
    const unit = model.units[from];
    if (!unit || !isSpaceUnit(state, unit)) break;
    sets[from]?.delete(id);
    from += 1;
  }
  while (to > from) {
    const unit = model.units[to - 1];
    if (!unit || !isSpaceUnit(state, unit)) break;
    sets[to - 1]?.delete(id);
    to -= 1;
  }
}

/** 强调标记不能紧贴空白：每个格式区间首尾的空白自动脱掉该格式。 */
function normalizeWhitespace(state: EditorState, model: LineModel, sets: Set<MarkId>[]): void {
  for (const id of EMPHASIS) {
    let index = 0;
    while (index < sets.length) {
      if (!sets[index]?.has(id)) {
        index += 1;
        continue;
      }
      let end = index + 1;
      while (end < sets.length && sets[end]?.has(id)) end += 1;
      trimMarkRun(state, model, sets, { id, start: index, end });
      index = end;
    }
  }
}

interface LinePlan {
  text: string;
  start: number;
  end: number;
}

interface LineArgs {
  line: Line;
  from: number;
  to: number;
  id: MarkId;
  target: boolean;
}

function applyTarget(
  model: LineModel,
  sets: Set<MarkId>[],
  args: { id: MarkId; target: boolean; start: number; end: number },
): boolean {
  const { id, target, start, end } = args;
  let changed = false;
  for (let index = start; index < end; index += 1) {
    const unit = model.units[index];
    const set = sets[index];
    if (!unit || !set || isAuto(unit)) continue;
    if (!target) {
      if (set.delete(id)) changed = true;
      continue;
    }
    if (id === "code") {
      if (set.size === 1 && set.has("code")) continue;
      sets[index] = new Set<MarkId>(["code"]);
      changed = true;
    } else if (!set.has("code") && !set.has(id)) {
      set.add(id);
      changed = true;
    }
  }
  return changed;
}

function planLine(state: EditorState, args: LineArgs): LinePlan | null {
  const { line, from, to, id, target } = args;
  const model = lineModel(state, line);
  const sets = model.units.map(effectiveMarks);
  const selStart = boundaryOf(model, Math.max(from, line.from));
  const selEnd = boundaryOf(model, Math.min(to, line.to));
  if (selEnd <= selStart) return null;

  const [trimStart, trimEnd] = trimUnits(state, model, selStart, selEnd);
  const markStart = target ? trimStart : selStart;
  const markEnd = target ? trimEnd : selEnd;
  if (markEnd <= markStart) return null;
  if (!applyTarget(model, sets, { id, target, start: markStart, end: markEnd })) return null;

  normalizeWhitespace(state, model, sets);
  const serialized = serializeLine(
    state,
    line,
    sets.map((set) => [...set].sort()),
  );
  const first = serialized.unitOut[markStart];
  const last = serialized.unitOut[markEnd - 1];
  const start = first?.from ?? 0;
  const end = last?.to ?? start;
  return { text: serialized.text, start, end };
}

/** 整段选区（可能跨行）的重排计划。行内格式不跨行，所以逐行算，再拼成一次事务。 */
export function planRewrite(
  state: EditorState,
  from: number,
  to: number,
  id: MarkId,
  target: boolean,
): Plan | null {
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(to).number;
  const changes: Plan["changes"] = [];
  let delta = 0;
  let anchor = from;
  let head = to;

  for (let number = first; number <= last; number += 1) {
    const line = state.doc.line(number);
    const plan = planLine(state, {
      line,
      from: Math.max(from, line.from),
      to: Math.min(to, line.to),
      id,
      target,
    });
    const base = line.from + delta;
    if (number === first) anchor = plan ? base + plan.start : from + delta;
    if (number === last) head = plan ? base + plan.end : to + delta;
    if (!plan) continue;

    const old = state.sliceDoc(line.from, line.to);
    if (plan.text === old) continue;
    changes.push({ from: line.from, to: line.to, insert: plan.text });
    delta += plan.text.length - old.length;
  }

  return changes.length === 0 ? null : { changes, selection: { anchor, head } };
}

/** 选区里这个格式的覆盖情况：全带 / 部分带 / 都不带。 */
export function markStats(
  state: EditorState,
  from: number,
  to: number,
  id: MarkId,
): "all" | "some" | "none" {
  if (to <= from) return "none";
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(to).number;
  let total = 0;
  let marked = 0;

  for (let number = first; number <= last; number += 1) {
    const line = state.doc.line(number);
    const model = lineModel(state, line);
    const [start, end] = trimUnits(
      state,
      model,
      boundaryOf(model, Math.max(from, line.from)),
      boundaryOf(model, Math.min(to, line.to)),
    );
    for (let index = start; index < end; index += 1) {
      const unit = model.units[index];
      if (!unit || isAuto(unit)) continue;
      const set = effectiveMarks(unit);
      if (id !== "code" && set.has("code")) continue;
      total += 1;
      if (set.has(id)) marked += 1;
    }
  }

  if (total === 0) return "none";
  return marked === total ? "all" : marked === 0 ? "none" : "some";
}
