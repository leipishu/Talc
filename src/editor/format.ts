import type { EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import { MARKS, markPlaceholder, markStats, planRewrite, type MarkId } from "./kit/inlineMark";
import { t } from "../i18n";
import { linkSpan } from "./kit/linkSpan";
import { applyTableInline } from "./table/domFormat";

/** 选区覆盖到的行。选区正好停在行首时，不算下一行——
 *  否则"选中一段"会把下一段一起改掉。 */
export function lineRange(state: EditorState): { from: number; to: number } {
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number;
  const last = to > from ? state.doc.lineAt(to - 1).number : first;
  return { from: state.doc.line(first).from, to: state.doc.line(last).to };
}

/** 行内格式：把选中的字符统一变成"开"或"关"，然后整行重新输出。
 *
 *  这是模型化的做法（见 `kit/inlineMark.ts`）：不在原文本上补/删标记，
 *  所以不存在叠层、落单、贴住一端要特殊处理这些情况。
 *  空选区插入占位符并选中它，接着打字就是内容。 */
function applyMark(view: EditorView, id: MarkId): void {
  const { state } = view;
  const { from, to } = state.selection.main;
  const spec = MARKS[id];

  if (from === to) {
    const placeholder = markPlaceholder(id);
    const insert = `${spec.before}${placeholder}${spec.after}`;
    view.dispatch({
      changes: { from, insert },
      selection: {
        anchor: from + spec.before.length,
        head: from + spec.before.length + placeholder.length,
      },
    });
    view.focus();
    return;
  }

  // 整段都带着 → 取消；部分带或都不带 → 统一加上（部分带时按钮本来就是灭的）
  const target = markStats(state, from, to, id) !== "all";
  const plan = planRewrite(state, from, to, id, target);
  if (!plan) return;
  view.dispatch({ changes: plan.changes, selection: plan.selection });
  view.focus();
}

/** 链接：`[文字](url)` 与 `[[双链]]` 不是对称标记，取消时要整段换成文字。
 *
 *  选区落在链接里但只盖住一部分时，先把整段选起来——绝不在链接里套链接。 */
function applyLink(view: EditorView, kind: "md" | "wiki"): void {
  const { state } = view;
  const { from, to } = state.selection.main;
  const span = linkSpan(state, from, to);

  if (span) {
    if (span.kind === kind && from <= span.labelFrom && to >= span.labelTo) {
      const label = state.sliceDoc(span.labelFrom, span.labelTo);
      view.dispatch({
        changes: { from: span.from, to: span.to, insert: label },
        selection: { anchor: span.from, head: span.from + label.length },
      });
      view.focus();
      return;
    }
    view.dispatch({ selection: { anchor: span.from, head: span.to } });
    view.focus();
    return;
  }

  const spec =
    kind === "md"
      ? { before: "[", after: "](https://)", placeholder: t("editor.placeholder.linkText") }
      : { before: "[[", after: "]]", placeholder: t("editor.placeholder.wiki") };
  const text = state.sliceDoc(from, to) || spec.placeholder;
  view.dispatch({
    changes: { from, to, insert: `${spec.before}${text}${spec.after}` },
    selection: { anchor: from + spec.before.length, head: from + spec.before.length + text.length },
  });
  view.focus();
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

/** 插入表格时的表头占位：跟随界面语言，英文用户不会得到中文表头。 */
export function tableHead(): string[] {
  return [1, 2, 3].map((n) => t("editor.placeholder.tableHead", { n }));
}

function table(view: EditorView): void {
  const head = tableHead();
  const row = `| ${head.join(" | ")} |`;
  const divider = `| ${head.map(() => "---").join(" | ")} |`;
  const empty = `| ${head.map(() => "  ").join(" | ")} |`;
  insertBlock(view, `${row}\n${divider}\n${empty}\n${empty}\n`);
}

/** 下一个可用脚注编号：取现有编号的最大值 +1。 */
function nextFootnote(doc: string): string {
  let max = 0;
  for (const match of doc.matchAll(/\[\^([^\]\s]+)\]/g)) {
    const value = Number(match[1]);
    if (Number.isFinite(value)) max = Math.max(max, value);
  }
  return String(max + 1);
}

/** 插入脚注：正文留编号，文末补定义行，光标落在定义处。
 *  不这么写就得记住 `[^1]` 与 `[^1]:` 两处语法。
 *
 *  选中一段文字时把这段搬进定义里——"选中 → 点脚注"是最自然的用法，
 *  否则用户还得先剪切再粘到文末。多行选区压成一行（脚注是单段）。 */
function footnote(view: EditorView): void {
  const { state } = view;
  const label = nextFootnote(state.doc.toString());
  const { from, to } = state.selection.main;
  const picked = state.sliceDoc(from, to).replace(/\s+/g, " ").trim();
  const tail = state.doc.length;
  const glue = state.doc.length > 0 && !state.doc.sliceString(tail - 1).endsWith("\n") ? "\n" : "";
  const definition = `${glue}\n[^${label}]: ${picked}`;

  view.dispatch({
    changes: [
      { from, to, insert: `[^${label}]` },
      { from: tail, to: tail, insert: definition },
    ],
    // 选中过文字时，光标落在定义正文末尾（继续写这条脚注）；否则落在冒号后面
    selection: { anchor: tail + definition.length },
    scrollIntoView: true,
  });
  view.focus();
}

const ACTIONS = {
  h1: (view) => toggleBlock(view, "h1"),
  h2: (view) => toggleBlock(view, "h2"),
  h3: (view) => toggleBlock(view, "h3"),
  bold: (view) => applyMark(view, "bold"),
  italic: (view) => applyMark(view, "italic"),
  strike: (view) => applyMark(view, "strike"),
  code: (view) => applyMark(view, "code"),
  link: (view) => applyLink(view, "md"),
  wiki: (view) => applyLink(view, "wiki"),
  quote: (view) => toggleBlock(view, "quote"),
  bullet: (view) => toggleBlock(view, "bullet"),
  ordered: (view) => toggleBlock(view, "ordered"),
  task: (view) => toggleBlock(view, "task"),
  codeblock: codeBlock,
  footnote,
  table,
  rule: (view) => insertBlock(view, "\n---\n"),
} satisfies Record<string, (view: EditorView) => void>;

export type FormatAction = keyof typeof ACTIONS;

export function runFormat(view: EditorView | null, action: FormatAction): void {
  if (!view) return;
  // 焦点在表格单元格里时，粗体/斜体/行内代码/删除线作用在单元格的 DOM 选区上：
  // 那时编辑器选区停在表格块首，走原来的路径等于什么都没改。
  if (applyTableInline(view, action)) return;
  ACTIONS[action](view);
}
