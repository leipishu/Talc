import type { EditorView } from "@codemirror/view";

/** 选中就包起来，没选中就插入占位符并选中它。 */
function wrap(view: EditorView, before: string, after: string, placeholder: string): void {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);
  const body = selected || placeholder;
  view.dispatch({
    changes: { from, to, insert: `${before}${body}${after}` },
    selection: {
      anchor: from + before.length,
      head: from + before.length + body.length,
    },
  });
  view.focus();
}

function selectedLines(view: EditorView): { from: number; to: number } {
  const { from, to } = view.state.selection.main;
  return { from: view.state.doc.lineAt(from).from, to: view.state.doc.lineAt(to).to };
}

/** 行首前缀的开关：全都已经有就去掉，否则补上。 */
function prefixLines(view: EditorView, pattern: RegExp, make: (index: number) => string): void {
  const { from, to } = selectedLines(view);
  const lines = view.state.sliceDoc(from, to).split("\n");
  const hasAll = lines.every((line) => pattern.test(line));
  const next = lines.map((line, index) => {
    const stripped = line.replace(pattern, "");
    return hasAll ? stripped : `${make(index)}${stripped}`;
  });
  view.dispatch({ changes: { from, to, insert: next.join("\n") } });
  view.focus();
}

const BULLET = /^\s*[-*+]\s+/;
const ORDERED = /^\s*\d+\.\s+/;
const TASK = /^\s*[-*+]\s+\[[ xX]\]\s+/;
const QUOTE = /^\s*>\s?/;

function heading(view: EditorView, level: number): void {
  const pattern = new RegExp(`^#{1,6}\\s+|^`);
  const { from, to } = selectedLines(view);
  const lines = view.state.sliceDoc(from, to).split("\n");
  const already = lines.every((line) => line.startsWith(`${"#".repeat(level)} `));
  const next = lines.map((line) => {
    const stripped = line.replace(pattern, "");
    return already ? stripped : `${"#".repeat(level)} ${stripped}`;
  });
  view.dispatch({ changes: { from, to, insert: next.join("\n") } });
  view.focus();
}

function insertBlock(view: EditorView, text: string, cursorOffset?: number): void {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + (cursorOffset ?? text.length) },
  });
  view.focus();
}

function codeBlock(view: EditorView): void {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);
  const text = selected ? `\`\`\`\n${selected}\n\`\`\`\n` : "```\n\n```\n";
  insertBlock(view, text, selected ? undefined : 4);
}

function table(view: EditorView): void {
  insertBlock(view, "| 列 1 | 列 2 |\n| --- | --- |\n|  |  |\n");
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
  bullet: (view) => prefixLines(view, BULLET, () => "- "),
  ordered: (view) => prefixLines(view, ORDERED, (index) => `${index + 1}. `),
  task: (view) => prefixLines(view, TASK, () => "- [ ] "),
  codeblock: codeBlock,
  table,
  rule: (view) => insertBlock(view, "\n---\n"),
} satisfies Record<string, (view: EditorView) => void>;

export type FormatAction = keyof typeof ACTIONS;

export function runFormat(view: EditorView | null, action: FormatAction): void {
  if (!view) return;
  ACTIONS[action](view);
}
