import type { EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";

/** 选区覆盖到的行。选区正好停在行首时，不算下一行——
 *  否则"选中一段"会把下一段一起改掉。 */
function lineRange(state: EditorState): { from: number; to: number } {
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number;
  const last = to > from ? state.doc.lineAt(to - 1).number : first;
  return { from: state.doc.line(first).from, to: state.doc.line(last).to };
}

/** 行内标记：选中什么就只包什么；已经包着就拆掉。
 *  空选区插入占位符并选中它，接着打字就是内容。 */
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

  const left = state.sliceDoc(Math.max(0, from - before.length), from);
  const right = state.sliceDoc(to, Math.min(state.doc.length, to + after.length));

  // 外侧紧贴同一个符号时不能拆：`**粗**` 上点斜体，看到的是
  // left=`*` / right=`*`，照直拆就会把粗体的星号啃掉一个。
  const beforeChar = state.sliceDoc(
    Math.max(0, from - before.length - 1),
    Math.max(0, from - before.length),
  );
  const afterChar = state.sliceDoc(
    Math.min(state.doc.length, to + after.length),
    Math.min(state.doc.length, to + after.length + 1),
  );
  const marker = before.charAt(0);
  const flanked = beforeChar === marker || afterChar === marker;

  if (left === before && right === after && !flanked) {
    // 已经包好了：只删标记，正文一个字都不动
    view.dispatch({
      changes: [
        { from: from - before.length, to: from, insert: "" },
        { from: to, to: to + after.length, insert: "" },
      ],
      selection: { anchor: from - before.length, head: to - before.length },
    });
  } else {
    view.dispatch({
      changes: { from, to, insert: `${before}${text}${after}` },
      selection: { anchor: from + before.length, head: from + before.length + text.length },
    });
  }
  view.focus();
}

/** 行首前缀的开关：全都有就去掉，否则统一补上。
 *  补之前先剥掉任何已有的列表前缀——`- 条目` 上加任务列表应该是
 *  `- [ ] 条目`，而不是 `- [ ] - 条目`。 */
function prefixLines(
  view: EditorView,
  pattern: RegExp,
  make: (index: number) => string,
  strip: RegExp = pattern,
): void {
  const { state } = view;
  const { from, to } = lineRange(state);
  const lines = state.sliceDoc(from, to).split("\n");
  const hasAll = lines.every((line) => pattern.test(line));
  const next = lines.map((line, index) => {
    const stripped = line.replace(strip, "");
    return hasAll ? stripped : `${make(index)}${stripped}`;
  });
  view.dispatch({ changes: { from, to, insert: next.join("\n") } });
  view.focus();
}

const BULLET = /^\s*[-*+]\s+/;
const ORDERED = /^\s*\d+\.\s+/;
const TASK = /^\s*[-*+]\s+\[[ xX]\]\s+/;
const QUOTE = /^\s*>\s?/;
const HEADING = /^#{1,6}\s+/;
/** 任何列表前缀（任务 / 无序 / 有序）。 */
const ANY_LIST = /^\s*(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+\.\s+)/;

function heading(view: EditorView, level: number): void {
  const { state } = view;
  const { from, to } = lineRange(state);
  const lines = state.sliceDoc(from, to).split("\n");
  const mark = "#".repeat(level);
  const already = lines.every((line) => line.startsWith(`${mark} `));
  const next = lines.map((line) => {
    const stripped = line.replace(HEADING, "");
    return already ? stripped : `${mark} ${stripped}`;
  });
  view.dispatch({ changes: { from, to, insert: next.join("\n") } });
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
  h1: (view) => heading(view, 1),
  h2: (view) => heading(view, 2),
  h3: (view) => heading(view, 3),
  bold: (view) => wrap(view, "**", "**", "粗体"),
  italic: (view) => wrap(view, "*", "*", "斜体"),
  strike: (view) => wrap(view, "~~", "~~", "删除线"),
  code: (view) => wrap(view, "`", "`", "代码"),
  link: (view) => wrap(view, "[", "](https://)", "链接文字"),
  quote: (view) => prefixLines(view, QUOTE, () => "> "),
  bullet: (view) => prefixLines(view, BULLET, () => "- ", ANY_LIST),
  ordered: (view) => prefixLines(view, ORDERED, (index) => `${index + 1}. `, ANY_LIST),
  task: (view) => prefixLines(view, TASK, () => "- [ ] ", ANY_LIST),
  codeblock: codeBlock,
  table,
  rule: (view) => insertBlock(view, "\n---\n"),
} satisfies Record<string, (view: EditorView) => void>;

export type FormatAction = keyof typeof ACTIONS;

export function runFormat(view: EditorView | null, action: FormatAction): void {
  if (!view) return;
  ACTIONS[action](view);
}
