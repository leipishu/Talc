import type { EditorState } from "@codemirror/state";
import { boundaryOf, isPlainContext } from "./caret";
import { lineModel, type LineModel, type MarkSpan, type Unit } from "./inline";
import { parsePrefix } from "./prefix";

export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

export interface EditPlan {
  changes: TextChange[];
  selection: { anchor: number; head: number };
}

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

function prefixOf(model: LineModel): string {
  return model.line.text.slice(0, model.prefixEnd - model.line.from);
}

/** 回车：在光标处拆行，跨行的行内格式在两侧各自闭合、重新打开。
 *  加粗中间回车会得到两个加粗行，而不是一行半截标记。 */
export function splitPlan(state: EditorState, pos: number): EditPlan | null {
  if (!isPlainContext(state, pos)) return null;
  const line = state.doc.lineAt(pos);
  const model = lineModel(state, line);
  const prefix = parsePrefix(prefixOf(model));
  const units = model.units;
  const boundary = boundaryOf(model, pos);

  if (units.length === 0) {
    if (prefix.isList) {
      // 空列表项回车：退出列表，回到引用前缀（若有）
      const from = line.from + prefix.quotePart.length;
      return {
        changes: [{ from, to: model.prefixEnd, insert: "" }],
        selection: { anchor: from, head: from },
      };
    }
    const at = line.to;
    const insert = `\n${prefix.newPrefix}`;
    const caret = at + insert.length;
    return { changes: [{ from: at, to: at, insert }], selection: { anchor: caret, head: caret } };
  }

  const left = units.slice(0, boundary);
  const right = units.slice(boundary);
  const leftMarks = left.length > 0 ? left[left.length - 1].marks : [];
  const rightMarks = right.length > 0 ? right[0].marks : [];
  const splittable = (mark: MarkSpan) => mark.kind !== "autolink";
  // 自动链接 `<url>` 从中间拆开没有合法写法，交回默认行为
  if (leftMarks.some((mark) => mark.kind === "autolink" && rightMarks.includes(mark))) return null;
  const continuing = leftMarks.filter((mark) => splittable(mark) && rightMarks.includes(mark));
  const closers = continuing
    .slice()
    .reverse()
    .map((mark) => mark.closeText)
    .join("");
  const openers = continuing.map((mark) => mark.openText).join("");

  if (boundary === 0) {
    const start =
      rightMarks.length > 0 ? Math.min(...rightMarks.map((mark) => mark.openFrom)) : right[0].from;
    const existingOpen = rightMarks.reduce((sum, mark) => sum + mark.openText.length, 0);
    const insert = `\n${prefix.newPrefix}`;
    const caret = start + insert.length + existingOpen;
    return {
      changes: [{ from: start, to: start, insert }],
      selection: { anchor: caret, head: caret },
    };
  }

  const leftLast = left[left.length - 1];
  const closingLeft = leftMarks.filter((mark) => !continuing.includes(mark));
  const at = leftLast.to + closingLeft.reduce((sum, mark) => sum + mark.closeText.length, 0);
  const insert = `${closers}\n${prefix.newPrefix}${openers}`;
  const rightOpen = rightMarks.reduce((sum, mark) => sum + mark.openText.length, 0);
  const caret = at + closers.length + 1 + prefix.newPrefix.length + rightOpen;
  return { changes: [{ from: at, to: at, insert }], selection: { anchor: caret, head: caret } };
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
  const wrapped = `${open}${text}${close}`;
  const changes = del.changes.map((change) => ({ ...change }));
  if (changes.length > 0 && changes[0].from === del.caret) changes[0].insert = wrapped;
  else changes.unshift({ from: del.caret, to: del.caret, insert: wrapped });
  const caret = del.caret + open.length + text.length;
  return { changes, selection: { anchor: caret, head: caret } };
}
