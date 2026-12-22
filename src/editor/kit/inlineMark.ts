import { syntaxTree } from "@codemirror/language";
import type { EditorState, Line } from "@codemirror/state";

/** 行内格式的**模型**：把一行的标记符号摘掉，只留"可编辑的字符 + 每个字符带不带这个格式"。
 *
 *  所有操作都在这个模型上做，最后整行重新输出。只有一条规则：
 *  **选中的字符统一变成"开"或"关"**。
 *
 *  以前是在原文本上"补标记 / 删标记"，于是每多一种选区就多一种分支：
 *  补了不收会落单（`标识动效**`）、补多了会叠层（`****标识动效****`）、
 *  贴住一端要删原来的标记……穷举不完。改成模型之后这些情况不存在了：
 *  输出永远是最小、成对的标记，中间不可能夹着别人的符号。
 */

export type MarkId = "bold" | "italic" | "strike" | "code";

export interface MarkSpec {
  /** 语法树里的节点名 */
  node: string;
  before: string;
  after: string;
  /** 空选区时插进去、并选中的占位文字 */
  placeholder: string;
}

export const MARKS: Record<MarkId, MarkSpec> = {
  bold: { node: "StrongEmphasis", before: "**", after: "**", placeholder: "粗体" },
  italic: { node: "Emphasis", before: "*", after: "*", placeholder: "斜体" },
  strike: { node: "Strikethrough", before: "~~", after: "~~", placeholder: "删除线" },
  code: { node: "InlineCode", before: "`", after: "`", placeholder: "代码" },
};

/** 一行里的"明文视图"：每个字符是什么、在原文哪个位置、带不带这个格式。 */
interface Plain {
  chars: string[];
  at: number[];
  on: boolean[];
}

interface Span {
  from: number;
  to: number;
  contentFrom: number;
  contentTo: number;
}

/** 这一行里所有该格式的节点。标记符号的长度由节点自己给（`**` / `__` / `` ` `` 都行）。 */
function spansOf(state: EditorState, line: Line, name: string): Span[] {
  const out: Span[] = [];
  syntaxTree(state).iterate({
    from: line.from,
    to: line.to,
    enter: (ref) => {
      if (ref.name !== name) return;
      if (ref.from < line.from || ref.to > line.to) return;
      // 首尾两个子节点就是两侧的标记，去掉它们剩下的才是内容
      const first = ref.node.firstChild;
      const last = ref.node.lastChild;
      if (!first || !last || first.from === last.from) return;
      out.push({ from: ref.from, to: ref.to, contentFrom: first.to, contentTo: last.from });
    },
  });
  return out;
}

function plainOf(state: EditorState, line: Line, name: string): Plain {
  const chars: string[] = [];
  const at: number[] = [];
  const on: boolean[] = [];

  const push = (start: number, end: number, marked: boolean) => {
    const piece = state.sliceDoc(start, end);
    for (let i = 0; i < piece.length; i += 1) {
      chars.push(piece.charAt(i));
      at.push(start + i);
      on.push(marked);
    }
  };

  let cursor = line.from;
  for (const span of spansOf(state, line, name)) {
    if (span.from > cursor) push(cursor, span.from, false);
    push(span.contentFrom, span.contentTo, true);
    cursor = span.to;
  }
  if (cursor < line.to) push(cursor, line.to, false);

  return { chars, at, on };
}

/** 原文位置 → 明文下标。落在标记符号里的位置会吸附到相邻的明文字符上。 */
function indexAt(plain: Plain, pos: number): number {
  let i = 0;
  while (i < plain.at.length && plain.at[i] < pos) i += 1;
  return i;
}

/** 选区首尾空白不参与格式判定与标记包裹：`*文字 *` 无法被 Markdown 解析。 */
function trimEdges(plain: Plain, start: number, end: number): [number, number] {
  let from = start;
  let to = end;
  while (from < to && /\s/.test(plain.chars[from] ?? "")) from += 1;
  while (to > from && /\s/.test(plain.chars[to - 1] ?? "")) to -= 1;
  return [from, to];
}

/** 把一行重排成"选区统一为 target"之后的样子。返回新行文本与选区在新行里的起止。
 *  没有可改的字符（选区只盖住了标记符号）时返回 null。 */
interface LinePlan {
  text: string;
  start: number;
  end: number;
}

interface LineArgs {
  line: Line;
  spec: MarkSpec;
  from: number;
  to: number;
  target: boolean;
}

function planLine(state: EditorState, args: LineArgs): LinePlan | null {
  const { line, spec, from, to, target } = args;
  const plain = plainOf(state, line, spec.node);
  let [start, end] = trimEdges(plain, indexAt(plain, from), indexAt(plain, to));
  // 选中文字首尾的空白不包进标记，否则会拼出 `*文字 *` 这种无法解析的写法
  if (!target) {
    start = indexAt(plain, from);
    end = indexAt(plain, to);
  }
  if (start >= end) return null;

  for (let i = start; i < end; i += 1) plain.on[i] = target;

  // 相邻同态的字符合成一段，带格式的段两侧各写一个标记
  let text = "";
  const begin: number[] = [];
  const finish: number[] = [];
  let i = 0;
  while (i < plain.chars.length) {
    const marked = plain.on[i];
    let j = i;
    while (j < plain.chars.length && plain.on[j] === marked) j += 1;
    if (marked) text += spec.before;
    for (let k = i; k < j; k += 1) {
      begin[k] = text.length;
      text += plain.chars[k];
      finish[k] = text.length;
    }
    if (marked) text += spec.after;
    i = j;
  }

  return { text, start: begin[start], end: finish[end - 1] };
}

export interface Plan {
  changes: { from: number; to: number; insert: string }[];
  selection: { anchor: number; head: number };
}

/** 整段选区（可能跨行）的重排计划。行内格式不跨行，所以逐行算，再拼成一次事务。 */
export function planRewrite(
  state: EditorState,
  from: number,
  to: number,
  id: MarkId,
  target: boolean,
): Plan | null {
  const spec = MARKS[id];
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
      spec,
      from: Math.max(from, line.from),
      to: Math.min(to, line.to),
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

/** 选区里这个格式的覆盖情况：全带 / 部分带 / 都不带。
 *  工具栏只在 `all` 时点亮——部分带的时候点下去是"整体加上"，不是"取消"。 */
export function markStats(
  state: EditorState,
  from: number,
  to: number,
  id: MarkId,
): "all" | "some" | "none" {
  if (to <= from) return "none";
  const spec = MARKS[id];
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(to).number;
  let total = 0;
  let marked = 0;

  for (let number = first; number <= last; number += 1) {
    const line = state.doc.line(number);
    const plain = plainOf(state, line, spec.node);
    const [start, end] = trimEdges(
      plain,
      indexAt(plain, Math.max(from, line.from)),
      indexAt(plain, Math.min(to, line.to)),
    );
    for (let i = start; i < end; i += 1) {
      total += 1;
      if (plain.on[i]) marked += 1;
    }
  }

  if (total === 0) return "none";
  return marked === total ? "all" : marked === 0 ? "none" : "some";
}
