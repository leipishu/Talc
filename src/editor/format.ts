import type { EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import {
  coveredSpan,
  enclosing,
  linkSpan,
  spansTouching,
  splitMark,
  stripMarks,
  type MarkRange,
  type MarkSpan,
} from "./kit/markState";

/** 选区覆盖到的行。选区正好停在行首时，不算下一行——
 *  否则"选中一段"会把下一段一起改掉。 */
export function lineRange(state: EditorState): { from: number; to: number } {
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number;
  const last = to > from ? state.doc.lineAt(to - 1).number : first;
  return { from: state.doc.line(first).from, to: state.doc.line(last).to };
}

/** 选区外侧是否贴着同一个符号：`**粗**` 上点斜体时看到的是 left/right 各一个 `*`，
 *  照直拆会把粗体的星号啃掉一个。
 *
 *  必须先确认标记真的在那儿，再看它外侧还贴着不贴着同一个字符——
 *  否则选区左边是普通文字时，会拿"标记本该在的位置"往前多算一格，
 *  把 `**标识动效**` 里 `**` 的第二个星号当成"紧贴标记"（部分重叠因此走错分支）。 */
function flankedAt(state: EditorState, from: number, to: number, mark: MarkSpan): boolean {
  const { before, after } = mark;
  const marker = before.charAt(0);

  const leftFrom = Math.max(0, from - before.length);
  const leftOk =
    state.sliceDoc(leftFrom, from) === before &&
    state.sliceDoc(Math.max(0, leftFrom - 1), leftFrom) === marker;

  const rightTo = Math.min(state.doc.length, to + after.length);
  const rightOk =
    state.sliceDoc(to, rightTo) === after &&
    state.sliceDoc(rightTo, Math.min(state.doc.length, rightTo + 1)) === marker;

  return leftOk || rightOk;
}

/** 正好被标记包住：只删两侧标记，正文一个字都不动。 */
function unwrapExact(view: EditorView, from: number, to: number, mark: MarkSpan): boolean {
  const { state } = view;
  if (flankedAt(state, from, to, mark)) return false;
  const left = state.sliceDoc(Math.max(0, from - mark.before.length), from);
  const right = state.sliceDoc(to, Math.min(state.doc.length, to + mark.after.length));
  if (left !== mark.before || right !== mark.after) return false;

  view.dispatch({
    changes: [
      { from: from - mark.before.length, to: from, insert: "" },
      { from: to, to: to + mark.after.length, insert: "" },
    ],
    selection: { anchor: from - mark.before.length, head: to - mark.before.length },
  });
  view.focus();
  return true;
}

/** 选区与已有标记有交情：落在里面只拆选中段，盖住整段就整段剥，
 *  部分重叠则并集归一化。返回 false 表示附近没有同类标记。 */
function reformat(view: EditorView, from: number, to: number, mark: MarkSpan): boolean {
  const { state } = view;
  if (flankedAt(state, from, to, mark)) return false;

  const inside = enclosing(state, from, to, mark);
  const split = inside ? splitMark(from, to, inside, mark) : null;
  if (split) {
    view.dispatch({
      changes: split.changes,
      selection: { anchor: split.anchor, head: split.head },
    });
    view.focus();
    return true;
  }

  const covered = coveredSpan(state, from, to, mark);
  if (covered) {
    unwrapSpan(view, covered, mark);
    return true;
  }

  const touching = spansTouching(state, from, to, mark);
  if (touching.length === 0) return false;
  normalizeWrap(view, from, to, touching, mark);
  return true;
}

/** 行内标记：选中什么就只包什么；已经包着就拆掉。
 *  空选区插入占位符并选中它，接着打字就是内容。
 *
 *  选区与已有标记的五种关系见 `kit/markState.ts` 顶部那张表。
 *  关键是**绝不叠标记**：与已有段重叠时先归一化再包，
 *  否则会写出 `****加粗文字****` 这种谁都不认识的东西。 */
function wrap(view: EditorView, before: string, after: string, placeholder: string): void {
  const { state } = view;
  const { from, to } = state.selection.main;
  const text = state.sliceDoc(from, to);

  if (!text) {
    const insert = `${before}${placeholder}${after}`;
    view.dispatch({
      changes: { from, to, insert },
      selection: {
        anchor: from + before.length,
        head: from + before.length + placeholder.length,
      },
    });
    view.focus();
    return;
  }

  // 链接与双链不是对称标记：整段换成文字，或者先把整段选起来
  if ((before === "[" || before === "[[") && toggleLink(view, before === "[" ? "md" : "wiki")) {
    return;
  }

  const mark = { before, after };
  if (unwrapExact(view, from, to, mark) || reformat(view, from, to, mark)) return;

  view.dispatch({
    changes: { from, to, insert: `${before}${text}${after}` },
    selection: { anchor: from + before.length, head: from + before.length + text.length },
  });
  view.focus();
}

/** 整段剥掉标记，只留文字。 */
function unwrapSpan(view: EditorView, span: MarkRange, mark: MarkSpan): void {
  const content = stripMarks(view.state.sliceDoc(span.contentFrom, span.contentTo), mark);
  view.dispatch({
    changes: { from: span.from, to: span.to, insert: content },
    selection: { anchor: span.from, head: span.from + content.length },
  });
  view.focus();
}

/** 选区与已有标记部分重叠：把并集里的同类标记全部剥掉，再整体包一次。
 *  这样无论选区从哪儿切进来，结果都只有一对标记。 */
function normalizeWrap(
  view: EditorView,
  from: number,
  to: number,
  spans: MarkRange[],
  mark: MarkSpan,
): void {
  const start = Math.min(from, ...spans.map((item) => item.from));
  const end = Math.max(to, ...spans.map((item) => item.to));
  const inner = stripMarks(view.state.sliceDoc(start, end), mark);
  view.dispatch({
    changes: { from: start, to: end, insert: `${mark.before}${inner}${mark.after}` },
    selection: {
      anchor: start + mark.before.length,
      head: start + mark.before.length + inner.length,
    },
  });
  view.focus();
}

/** 链接按钮：选中了文字就整段换成文字（取消链接），只选中一部分就先把整段选起来。
 *  返回 false 表示选区附近没有链接，交给普通包裹。 */
function toggleLink(view: EditorView, kind: "md" | "wiki"): boolean {
  const { state } = view;
  const { from, to } = state.selection.main;
  const span = linkSpan(state, from, to);
  if (!span) return false;

  // 种类不对（在 md 链接上点了双链）或者只选中一段：先选整段，别在里面套
  if (span.kind !== kind || from > span.labelFrom || to < span.labelTo) {
    view.dispatch({ selection: { anchor: span.from, head: span.to } });
    view.focus();
    return true;
  }

  const label = state.sliceDoc(span.labelFrom, span.labelTo);
  view.dispatch({
    changes: { from: span.from, to: span.to, insert: label },
    selection: { anchor: span.from, head: span.from + label.length },
  });
  view.focus();
  return true;
}

const BULLET = /^[-*+]\s+(?!\[[ xX]\])/;
const ORDERED = /^\d+\.\s+/;
const TASK = /^[-*+]\s+\[[ xX]\]\s+/;
const QUOTE = /^>\s?/;
const HEADING = /^(#{1,6})\s+/;
/** 任何一种列表前缀（任务 / 无序 / 有序）。 */
const ANY_LIST = /^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)/;
const INDENT = /^\s*/;

/** 缩进归缩进、前缀归前缀：嵌套列表的缩进要留着，不能被当成前缀吃掉。 */
export function splitIndent(line: string): [string, string] {
  const indent = INDENT.exec(line)?.[0] ?? "";
  return [indent, line.slice(indent.length)];
}

/** 块级前缀是一个家族：一段要么是标题，要么是引用，要么是列表。
 *  换种类时先把别的剥干净，否则会写出 `# - 条目` 这种不成立的行。 */
function stripBlock(body: string): string {
  let out = body;
  for (;;) {
    const next = out.replace(HEADING, "").replace(QUOTE, "").replace(ANY_LIST, "");
    if (next === out) return out;
    out = next;
  }
}

/** 每种块级前缀的开关规则。缩进不参与匹配，`splitIndent` 先剥掉。 */
const BLOCK_RULES: Partial<
  Record<FormatAction, { pattern: RegExp; make: (index: number) => string }>
> = {
  h1: { pattern: /^#{1}\s+/, make: () => "# " },
  h2: { pattern: /^#{2}\s+/, make: () => "## " },
  h3: { pattern: /^#{3}\s+/, make: () => "### " },
  quote: { pattern: QUOTE, make: () => "> " },
  bullet: { pattern: BULLET, make: () => "- " },
  ordered: { pattern: ORDERED, make: (index) => `${index + 1}. ` },
  task: { pattern: TASK, make: () => "- [ ] " },
};

/** 行首前缀的开关（纯文本版，供单测与 `toggleBlock` 共用）。
 *
 *  所有行都带着这一种前缀 → 剥掉；否则统一换成这一种，并把家族里的其他前缀
 *  先清干净——一段要么是标题、要么是引用、要么是列表，不能叠加。 */
export function toggleKind(lines: string[], kind: FormatAction): string[] {
  const rule = BLOCK_RULES[kind];
  if (!rule) return lines;
  const hasAll = lines.every((line) => rule.pattern.test(splitIndent(line)[1]));
  return lines.map((line, index) => {
    const [indent, body] = splitIndent(line);
    return hasAll ? indent + stripBlock(body) : `${indent}${rule.make(index)}${stripBlock(body)}`;
  });
}

/** 一行当前属于哪一种块级前缀（按互斥家族取第一个命中的）。
 *  工具栏的选中态与 `toggleKind` 读同一组正则，亮着的时候点下去必然是剥离。 */
export function blockKind(body: string): FormatAction | null {
  const heading = HEADING.exec(body);
  if (heading) {
    const level = heading[1].length;
    if (level === 1) return "h1";
    if (level === 2) return "h2";
    if (level === 3) return "h3";
    return null;
  }
  if (TASK.test(body)) return "task";
  if (ORDERED.test(body)) return "ordered";
  if (BULLET.test(body)) return "bullet";
  if (QUOTE.test(body)) return "quote";
  return null;
}

function toggleBlock(view: EditorView, kind: FormatAction): void {
  const { state } = view;
  const { from, to } = lineRange(state);
  const lines = state.sliceDoc(from, to).split("\n");
  view.dispatch({ changes: { from, to, insert: toggleKind(lines, kind).join("\n") } });
  view.focus();
}

/** 块级内容自己占一行：光标在行中间时先断行，插完再补一个换行。 */
function insertBlock(view: EditorView, text: string, select?: { from: number; to: number }): void {
  const { state } = view;
  const { from, to } = state.selection.main;
  const line = state.doc.lineAt(from);
  const needsBreak = from > line.from && state.sliceDoc(line.from, from).trim().length > 0;

  const prefix = needsBreak ? "\n" : "";
  const base = from + prefix.length;
  const insert = `${prefix}${text}`;

  view.dispatch({
    changes: { from, to, insert },
    selection: select
      ? { anchor: base + select.from, head: base + select.to }
      : { anchor: base + text.length },
  });
  view.focus();
}

function codeBlock(view: EditorView): void {
  const { state } = view;
  const { from, to } = state.selection.main;
  const selected = state.sliceDoc(from, to);
  if (selected) {
    insertBlock(view, `\`\`\`\n${selected}\n\`\`\`\n`);
    return;
  }
  insertBlock(view, "```\n\n```\n", { from: 4, to: 4 });
}

const TABLE_HEAD = ["列 1", "列 2", "列 3"];

function table(view: EditorView): void {
  const row = `| ${TABLE_HEAD.join(" | ")} |`;
  const divider = `| ${TABLE_HEAD.map(() => "---").join(" | ")} |`;
  const empty = `| ${TABLE_HEAD.map(() => "  ").join(" | ")} |`;
  insertBlock(view, `${row}\n${divider}\n${empty}\n${empty}\n`);
}

const ACTIONS = {
  h1: (view) => toggleBlock(view, "h1"),
  h2: (view) => toggleBlock(view, "h2"),
  h3: (view) => toggleBlock(view, "h3"),
  bold: (view) => wrap(view, "**", "**", "粗体"),
  italic: (view) => wrap(view, "*", "*", "斜体"),
  strike: (view) => wrap(view, "~~", "~~", "删除线"),
  code: (view) => wrap(view, "`", "`", "代码"),
  link: (view) => wrap(view, "[", "](https://)", "链接文字"),
  wiki: (view) => wrap(view, "[[", "]]", "双链"),
  quote: (view) => toggleBlock(view, "quote"),
  bullet: (view) => toggleBlock(view, "bullet"),
  ordered: (view) => toggleBlock(view, "ordered"),
  task: (view) => toggleBlock(view, "task"),
  codeblock: codeBlock,
  table,
  rule: (view) => insertBlock(view, "\n---\n"),
} satisfies Record<string, (view: EditorView) => void>;

export type FormatAction = keyof typeof ACTIONS;

export function runFormat(view: EditorView | null, action: FormatAction): void {
  if (!view) return;
  ACTIONS[action](view);
}
