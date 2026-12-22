import type { EditorState } from "@codemirror/state";
import { boundaryOf, isPlainContext } from "./caret";
import { lineModel, type LineModel, type MarkSpan, type Unit } from "./inline";
import { exitBlockPlan } from "./split";

export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

export interface EditPlan {
  changes: TextChange[];
  selection: { anchor: number; head: number };
}

export { splitPlan } from "./split";

export interface DeletePlan extends EditPlan {
  /** 删除后光标所在的源码位置（替换文本时从这里插入）。 */
  caret: number;
  /** 因内容清空而一起移除的格式标记。 */
  removedMarks: Set<MarkSpan>;
  /** 选区第一个可见字符携带的格式（替换文本继承它）。 */
  targetMarks: MarkSpan[];
}

interface Range {
  from: number;
  to: number;
}

function mergeRanges(ranges: Range[]): Range[] {
  const sorted = ranges.filter((range) => range.to > range.from).sort((a, b) => a.from - b.from);
  const out: Range[] = [];
  for (const range of sorted) {
    const last = out[out.length - 1];
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to);
    else out.push({ ...range });
  }
  return out;
}

function toChanges(ranges: Range[], insert = ""): TextChange[] {
  return ranges.map((range) => ({ from: range.from, to: range.to, insert }));
}

function unitRanges(
  model: LineModel,
  deleted: Unit[],
): { ranges: Range[]; removedMarks: Set<MarkSpan> } {
  const set = new Set(deleted);
  const ranges: Range[] = deleted.map((unit) => ({ from: unit.from, to: unit.to }));
  const removedMarks = new Set<MarkSpan>();
  for (const mark of model.marks) {
    const owned = model.units.filter((unit) => unit.marks.includes(mark));
    if (owned.length === 0 || !owned.every((unit) => set.has(unit))) continue;
    removedMarks.add(mark);
    ranges.push({ from: mark.openFrom, to: mark.openTo });
    ranges.push({ from: mark.closeFrom, to: mark.closeTo });
  }
  return { ranges, removedMarks };
}

/** 在格式边界输入空白：空白不能落进标记内侧，挪到标记外侧再插入。 */
export function spacePlan(state: EditorState, pos: number, text: string): EditPlan | null {
  if (!isPlainContext(state, pos)) return null;
  const line = state.doc.lineAt(pos);
  const model = lineModel(state, line);
  const ending = model.marks.some((mark) => mark.contentTo === pos && mark.kind !== "autolink");
  const starting = model.marks.some((mark) => mark.contentFrom === pos && mark.kind !== "autolink");
  if (!ending && !starting) return null;
  let target = pos;
  // 嵌套格式（`***x***`）要一路挪到最外层标记之外
  for (let guard = 0; guard < 8; guard += 1) {
    const marks = ending
      ? model.marks.filter((mark) => mark.contentTo === target && mark.kind !== "autolink")
      : model.marks.filter((mark) => mark.contentFrom === target && mark.kind !== "autolink");
    if (marks.length === 0) break;
    const next = ending
      ? Math.max(...marks.map((mark) => mark.closeTo))
      : Math.min(...marks.map((mark) => mark.openFrom));
    if (next === target) break;
    target = next;
  }
  if (target === pos) return null;
  const caret = target + text.length;
  return {
    changes: [{ from: target, to: target, insert: text }],
    selection: { anchor: caret, head: caret },
  };
}

function singleLineDelete(model: LineModel, deleted: Unit[]): DeletePlan | null {
  if (deleted.length === 0) return null;
  const { ranges, removedMarks } = unitRanges(model, deleted);
  const merged = mergeRanges(ranges);
  if (merged.length === 0) return null;
  const caret = merged[0].from;
  return {
    changes: toChanges(merged),
    selection: { anchor: caret, head: caret },
    caret,
    removedMarks,
    targetMarks: deleted[0].marks,
  };
}

function mergeLineRange(state: EditorState, lineNumber: number): Range | null {
  const line = state.doc.line(lineNumber);
  const model = lineModel(state, line);
  if (!isPlainContext(state, line.from)) return null;
  return { from: state.doc.line(lineNumber - 1).to, to: model.prefixEnd };
}

/** 退格：按可见字符删除；在格式开头退格不会吃掉标记符号，而是删前一个字符或并入上一行。 */
export function deleteBackwardPlan(state: EditorState, pos: number): DeletePlan | null {
  if (!isPlainContext(state, pos)) return null;
  const line = state.doc.lineAt(pos);
  const model = lineModel(state, line);
  const boundary = boundaryOf(model, pos);
  if (boundary === 0) {
    // 空块行退格：退出一层块前缀 / 容器，而不是合并到上一行（Word 习惯）。
    // 第一行没有上一行可合并，但空前缀仍可脱掉。
    const exit = exitBlockPlan(state, line, model, false);
    if (exit) {
      return {
        ...exit,
        caret: exit.selection.anchor,
        removedMarks: new Set(),
        targetMarks: [],
      };
    }
    if (line.number <= 1) return null;
    const range = mergeLineRange(state, line.number);
    if (!range) return null;
    const caret = range.from;
    return {
      changes: [{ ...range, insert: "" }],
      selection: { anchor: caret, head: caret },
      caret,
      removedMarks: new Set(),
      targetMarks: [],
    };
  }
  return singleLineDelete(model, [model.units[boundary - 1]]);
}

/** 删除：按可见字符删；在格式结尾删除不会吃掉收尾标记，而是删后一个字符或并入下一行。 */
export function deleteForwardPlan(state: EditorState, pos: number): DeletePlan | null {
  if (!isPlainContext(state, pos)) return null;
  const line = state.doc.lineAt(pos);
  const model = lineModel(state, line);
  const boundary = boundaryOf(model, pos);
  if (boundary < model.units.length) {
    return singleLineDelete(model, [model.units[boundary]]);
  }
  if (line.number >= state.doc.lines) return null;
  const next = state.doc.line(line.number + 1);
  const nextModel = lineModel(state, next);
  if (!isPlainContext(state, next.from)) return null;
  const range = { from: line.to, to: nextModel.prefixEnd };
  const caret = Math.min(pos, line.to);
  return {
    changes: [{ ...range, insert: "" }],
    selection: { anchor: caret, head: caret },
    caret,
    removedMarks: new Set(),
    targetMarks: [],
  };
}

/** 删除任意选区（可跨行）：删掉选区里的可见内容，空的格式标记一起收走，
 *  跨行时把后续行的块级前缀去掉、并入第一行。 */
export function deleteSelectionPlan(
  state: EditorState,
  from: number,
  to: number,
): DeletePlan | null {
  if (to <= from) return null;
  const first = state.doc.lineAt(from);
  const last = state.doc.lineAt(to > from ? to - 1 : from);
  const ranges: Range[] = [];
  const removedMarks = new Set<MarkSpan>();
  let targetMarks: MarkSpan[] = [];

  for (let number = first.number; number <= last.number; number += 1) {
    const line = state.doc.line(number);
    const model = lineModel(state, line);
    if (!isPlainContext(state, line.from)) return null;
    let deleted: Unit[];
    if (number === first.number && number === last.number) {
      deleted = model.units.filter((unit) => unit.from >= from && unit.to <= to);
    } else if (number === first.number) {
      deleted = model.units.filter((unit) => unit.from >= from);
    } else if (number === last.number) {
      deleted = model.units.filter((unit) => unit.to <= to);
    } else {
      deleted = model.units;
    }
    if (targetMarks.length === 0 && deleted.length > 0) targetMarks = deleted[0].marks;
    const part = unitRanges(model, deleted);
    ranges.push(...part.ranges);
    for (const mark of part.removedMarks) removedMarks.add(mark);
    if (number > first.number) {
      const merge = mergeLineRange(state, number);
      if (!merge) return null;
      ranges.push(merge);
    }
  }

  const merged = mergeRanges(ranges);
  if (merged.length === 0) return null;
  const caret = merged[0].from;
  return {
    changes: toChanges(merged),
    selection: { anchor: caret, head: caret },
    caret,
    removedMarks,
    targetMarks,
  };
}

/** 用输入文字替换选区：新文字继承选区首字符的格式；
 *  若该格式的标记因选区删空而被收走，就重新包一层同样的标记。 */
export function replaceSelectionPlan(
  state: EditorState,
  from: number,
  to: number,
  text: string,
): EditPlan | null {
  const del = deleteSelectionPlan(state, from, to);
  if (!del) return null;
  // 输入以 Markdown 标记开头时，让用户输入的标记自己定义格式（输入快捷方式仍然可用），
  // 不再把被删空的旧格式重新包一层，否则会拼出 `****文字****`。
  const typedSyntax = /^[*_~`[]/.test(text);
  const wrap = typedSyntax ? [] : del.targetMarks.filter((mark) => del.removedMarks.has(mark));
  const open = wrap.map((mark) => mark.openText).join("");
  const close = wrap
    .slice()
    .reverse()
    .map((mark) => mark.closeText)
    .join("");
  let wrapped = text;
  let caretOffset = text.length;
  if (wrap.length > 0) {
    // 空白放在标记外侧，避免拼出 `** 文字 **`
    const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
    const lead = match?.[1] ?? "";
    const core = match?.[2] ?? text;
    const trail = match?.[3] ?? "";
    if (core.length > 0) {
      wrapped = `${lead}${open}${core}${close}${trail}`;
      caretOffset = lead.length + open.length + core.length;
    }
  }
  const changes = del.changes.map((change) => ({ ...change }));
  if (changes.length > 0 && changes[0].from === del.caret) changes[0].insert = wrapped;
  else changes.unshift({ from: del.caret, to: del.caret, insert: wrapped });
  const caret = del.caret + caretOffset;
  return { changes, selection: { anchor: caret, head: caret } };
}
