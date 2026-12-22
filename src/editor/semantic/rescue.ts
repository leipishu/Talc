/** 中文标点紧贴强调标记时的救援解析。
 *
 *  CommonMark 的标点规则要求：闭合标记前面是标点、后面紧跟文字时不能闭合。
 *  `**《标题》**说`、`**“引号”**说`、`**你好。**世界` 在标准解析器里都会退化成
 *  普通文本，而中文写作里这种写法非常常见。这里在语法树之外做一次补充扫描：
 *  只放宽"标点相邻"这一条，空白规则保持不变（`a * b * c` 仍不是强调）；
 *  下划线只在标点相邻时放宽，避免 `foo_bar_baz` 被误判。
 *  已经由语法树识别出的同类型格式会被跳过，不重复生成。 */

import type { EditorState, Line } from "@codemirror/state";
import type { MarkSpan } from "./inline";

const PUNCT = /[\p{P}\p{S}]/u;
const SPACE = /\s/;

interface Run {
  ch: "*" | "~" | "_";
  start: number;
  end: number;
  len: number;
  canOpen: boolean;
  canClose: boolean;
}

interface Block {
  from: number;
  to: number;
}

interface SpanArgs {
  kind: MarkSpan["kind"];
  openFrom: number;
  openTo: number;
  closeFrom: number;
  closeTo: number;
  contentFrom: number;
  contentTo: number;
}

function lastChar(state: EditorState, line: Line, pos: number): string {
  if (pos <= line.from) return "";
  return Array.from(state.sliceDoc(line.from, pos)).at(-1) ?? "";
}

function firstChar(state: EditorState, line: Line, pos: number): string {
  if (pos >= line.to) return "";
  return Array.from(state.sliceDoc(pos, line.to))[0] ?? "";
}

function escaped(state: EditorState, line: Line, pos: number): boolean {
  let slashes = 0;
  for (let at = pos - 1; at >= line.from && state.sliceDoc(at, at + 1) === "\\"; at -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

interface Flags {
  sBefore: boolean;
  sAfter: boolean;
  pBefore: boolean;
  pAfter: boolean;
}

function spacey(ch: string): boolean {
  return ch === "" || SPACE.test(ch);
}

function punchy(ch: string): boolean {
  return ch !== "" && PUNCT.test(ch);
}

function leftFlanking(flags: Flags): boolean {
  return !flags.sAfter && (!flags.pAfter || flags.sBefore || flags.pBefore);
}

function rightFlanking(flags: Flags): boolean {
  return !flags.sBefore && (!flags.pBefore || flags.sAfter || flags.pAfter);
}

function underscoreOpen(flags: Flags): boolean {
  const left = leftFlanking(flags);
  const right = rightFlanking(flags);
  return (left && (!right || flags.pBefore)) || (flags.pAfter && !flags.sAfter);
}

function underscoreClose(flags: Flags): boolean {
  const left = leftFlanking(flags);
  const right = rightFlanking(flags);
  return (right && (!left || flags.pAfter)) || (flags.pBefore && !flags.sBefore);
}

function flanking(run: Omit<Run, "canOpen" | "canClose">, before: string, after: string): Run {
  const flags: Flags = {
    sBefore: spacey(before),
    sAfter: spacey(after),
    pBefore: punchy(before),
    pAfter: punchy(after),
  };
  if (run.ch === "*" || run.ch === "~") {
    return { ...run, canOpen: !flags.sAfter, canClose: !flags.sBefore };
  }
  return { ...run, canOpen: underscoreOpen(flags), canClose: underscoreClose(flags) };
}

function runAt(
  state: EditorState,
  line: Line,
  pos: number,
  sorted: Block[],
): { run: Run; next: number } | null {
  const ch = state.sliceDoc(pos, pos + 1);
  if (ch !== "*" && ch !== "~" && ch !== "_") return null;
  if (escaped(state, line, pos)) return null;

  let end = pos + 1;
  while (end < line.to && state.sliceDoc(end, end + 1) === ch) end += 1;
  // 语法树已有的标记区间可能切在连串标记中间，截到阻断区间之前
  const cut = sorted.find((block) => block.from > pos && block.from < end);
  if (cut) end = cut.from;
  const len = end - pos;
  if (len === 0) return null;
  if (ch === "~" && len !== 2) return null;
  if (ch !== "~" && len > 3) return null;
  const before = lastChar(state, line, pos);
  const after = firstChar(state, line, end);
  const base = { ch: ch as Run["ch"], start: pos, end, len };
  return { run: flanking(base, before, after), next: end };
}

function collectRuns(state: EditorState, line: Line, blocked: Block[]): Run[] {
  const sorted = blocked.filter((block) => block.to > block.from).sort((a, b) => a.from - b.from);
  const runs: Run[] = [];
  let index = 0;
  let pos = line.from;

  while (pos < line.to) {
    while (index < sorted.length && sorted[index].to <= pos) index += 1;
    const block = sorted[index];
    if (block && block.from <= pos) {
      pos = Math.max(pos, block.to);
      continue;
    }
    const found = runAt(state, line, pos, sorted);
    if (!found) {
      pos += 1;
      continue;
    }
    runs.push(found.run);
    pos = found.next;
  }
  return runs;
}

function spanOf(state: EditorState, args: SpanArgs): MarkSpan {
  const { kind, openFrom, openTo, closeFrom, closeTo, contentFrom, contentTo } = args;
  return {
    kind,
    nodeFrom: openFrom,
    nodeTo: closeTo,
    contentFrom,
    contentTo,
    openFrom,
    openTo,
    closeFrom,
    closeTo,
    openText: state.sliceDoc(openFrom, openTo),
    closeText: state.sliceDoc(closeFrom, closeTo),
    rescued: true,
  };
}

function simpleSpan(state: EditorState, open: Run, close: Run): MarkSpan | null {
  const start = open.start;
  const closeStart = close.start;
  const contentFrom = open.end;
  const contentTo = closeStart;
  if (open.ch === "~") {
    return spanOf(state, {
      kind: "strike",
      openFrom: start,
      openTo: start + 2,
      closeFrom: closeStart,
      closeTo: closeStart + 2,
      contentFrom,
      contentTo,
    });
  }
  if (open.len === 1) {
    return spanOf(state, {
      kind: "em",
      openFrom: start,
      openTo: start + 1,
      closeFrom: closeStart,
      closeTo: closeStart + 1,
      contentFrom,
      contentTo,
    });
  }
  if (open.len === 2) {
    return spanOf(state, {
      kind: "strong",
      openFrom: start,
      openTo: start + 2,
      closeFrom: closeStart,
      closeTo: closeStart + 2,
      contentFrom,
      contentTo,
    });
  }
  return null;
}

function tripleSpans(state: EditorState, open: Run, close: Run): MarkSpan[] {
  // ***文字***：外层斜体、内层加粗，内容都取最内侧文字区间
  const start = open.start;
  const closeStart = close.start;
  const inner = start + 3;
  const strong = spanOf(state, {
    kind: "strong",
    openFrom: start + 1,
    openTo: start + 3,
    closeFrom: closeStart,
    closeTo: closeStart + 2,
    contentFrom: inner,
    contentTo: closeStart,
  });
  const em = spanOf(state, {
    kind: "em",
    openFrom: start,
    openTo: start + 1,
    closeFrom: closeStart + 2,
    closeTo: closeStart + 3,
    contentFrom: inner,
    contentTo: closeStart,
  });
  return [em, strong];
}

function spansFor(state: EditorState, open: Run, close: Run): MarkSpan[] {
  if (open.ch !== "~" && open.len === 3) return tripleSpans(state, open, close);
  const span = simpleSpan(state, open, close);
  return span ? [span] : [];
}

function overlaps(a: MarkSpan, b: MarkSpan): boolean {
  return a.nodeFrom < b.nodeTo && b.nodeFrom < a.nodeTo;
}

function accept(out: MarkSpan[], taken: MarkSpan[], candidate: MarkSpan): void {
  if (taken.some((mark) => mark.kind === candidate.kind && overlaps(mark, candidate))) return;
  out.push(candidate);
  taken.push(candidate);
}

function closeRun(
  stack: Run[],
  run: Run,
  state: EditorState,
  out: MarkSpan[],
  taken: MarkSpan[],
): boolean {
  if (!run.canClose) return false;
  for (let at = stack.length - 1; at >= 0; at -= 1) {
    const open = stack[at];
    if (open.ch !== run.ch || open.len !== run.len) continue;
    const content = state.sliceDoc(open.end, run.start);
    if (content.trim().length === 0) continue;
    for (const candidate of spansFor(state, open, run)) accept(out, taken, candidate);
    stack.splice(at);
    return true;
  }
  return false;
}

/** 补充识别被 CommonMark 标点规则拒绝的强调 / 删除线区间。 */
export function rescueMarks(
  state: EditorState,
  line: Line,
  existing: MarkSpan[],
  hidden: Block[],
): MarkSpan[] {
  const codeBlocks: Block[] = existing
    .filter((mark) => mark.kind === "code")
    .map((mark) => ({ from: mark.nodeFrom, to: mark.nodeTo }));
  const runs = collectRuns(state, line, [...hidden, ...codeBlocks]);
  const stack: Run[] = [];
  const out: MarkSpan[] = [];
  const taken = [...existing];

  for (const run of runs) {
    if (closeRun(stack, run, state, out, taken)) continue;
    if (run.canOpen) stack.push(run);
  }
  return out;
}
