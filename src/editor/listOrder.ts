import { syntaxTree } from "@codemirror/language";
import type { ChangeSet, EditorState, Text } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

/** 行首标记：`- ` / `* ` / `+ ` / `1. ` / `2) `。
 *  缩进、标记、标记后的空白都算进来，这一段的右边缘就是"抓取区"的边界。 */
const MARK = /^(\s*)([-*+]|\d+[.)])(\s+)/;

/** 有序条目的编号：只认数字与分隔符，重排时只换数字。 */
const ORDERED = /^(\s*)(\d+)([.)])(\s+)/;

/** 一个条目占的整段行：首行行首到末行行尾。子列表属于条目，跟着一起搬。 */
export interface Block {
  from: number;
  to: number;
  last: number;
}

/** 一处文本替换：把 [from, to) 换成 insert。 */
export interface Edit {
  from: number;
  to: number;
  insert: string;
}

/** 有序列表的一块：同缩进的连续条目，行号范围含各自的子内容。 */
export interface OrderedBlock {
  first: number;
  last: number;
  indent: string;
}

export function itemAt(state: EditorState, pos: number): SyntaxNode | null {
  const tree = syntaxTree(state);
  // 两个方向都试：指针停在条目末尾时，`side: 1` 会解析成"下一个块"，
  // 那一侧根本没有 ListItem；`side: -1` 才回到刚结束的这一条。
  for (const side of [1, -1] as const) {
    let node: SyntaxNode | null = tree.resolveInner(pos, side);
    while (node) {
      if (node.name === "ListItem") return node;
      node = node.parent;
    }
  }
  return null;
}

export function blockOf(state: EditorState, item: SyntaxNode): Block {
  return {
    from: state.doc.lineAt(item.from).from,
    to: state.doc.lineAt(item.to).to,
    last: state.doc.lineAt(item.to).number,
  };
}

/** 条目的缩进：只跟同级条目换位置，往子列表里塞的语义说不清。 */
export function indentOf(state: EditorState, item: SyntaxNode): string {
  const match = MARK.exec(state.doc.lineAt(item.from).text);
  return match ? match[1] : "";
}

/** 行首标记连同后面空白有多长：抓取区的右边界靠它算。不是条目返回 0。 */
export function markerWidth(text: string): number {
  const match = MARK.exec(text);
  return match ? match[0].length : 0;
}

/** 嵌套一级的缩进：无序列表对齐 `- ` 的正文列，有序列表对齐 `1. ` 的正文列。 */
export function indentUnit(kind: string): string {
  return kind === "OrderedList" ? "   " : "  ";
}

/** 缩进深度（级数）。 */
export function indentLevel(indent: string, unit: string): number {
  if (!unit.length) return 0;
  return Math.floor(indent.length / unit.length);
}

export function indentFor(level: number, unit: string): string {
  return unit.repeat(Math.max(0, level));
}

/** 把整段列表文本的基准缩进从 oldIndent 改成 newIndent；子行保留相对缩进。 */
export function reindent(text: string, oldIndent: string, newIndent: string): string {
  if (oldIndent === newIndent) return text;
  return text
    .split("\n")
    .map((line) => {
      if (!line.trim()) return line;
      if (line.startsWith(oldIndent)) return newIndent + line.slice(oldIndent.length);
      const lead = line.length - line.trimStart().length;
      return newIndent + line.slice(Math.min(lead, oldIndent.length));
    })
    .join("\n");
}

/** 行首缩进的宽度：用来判断"这一行是上一条的子内容"。 */
function depthOf(text: string): number {
  return text.length - text.trimStart().length;
}

/** pos 所在的有序列表块。
 *
 *  上下扩的时候，缩进更深的行（子列表、条目的续行）算这一块的内部，跟着一起跨过去；
 *  空行、缩进更浅的行、别的块都是边界——markdown 里空行本来就把列表断开。 */
export function orderedBlock(doc: Text, pos: number): OrderedBlock | null {
  const line = doc.lineAt(Math.max(0, Math.min(pos, doc.length)));
  const head = ORDERED.exec(line.text);
  if (!head) return null;
  const indent = head[1];
  const depth = indent.length;

  let first = line.number;
  while (first > 1) {
    const prev = doc.line(first - 1);
    if (!prev.text.trim()) break;
    if (depthOf(prev.text) > depth) {
      first -= 1;
      continue;
    }
    const mark = ORDERED.exec(prev.text);
    if (!mark || mark[1] !== indent) break;
    first -= 1;
  }

  let last = line.number;
  while (last < doc.lines) {
    const next = doc.line(last + 1);
    if (!next.text.trim()) break;
    if (depthOf(next.text) > depth) {
      last += 1;
      continue;
    }
    const mark = ORDERED.exec(next.text);
    if (!mark || mark[1] !== indent) break;
    last += 1;
  }

  return { first, last, indent };
}

/** 把这一块的编号按顺序重排，从 start 起。只换数字，缩进与分隔符原样留着。
 *  编号本来就对的行不出改动——空列表搬来搬去不该留下满屏 diff。 */
export function renumberBlock(doc: Text, block: OrderedBlock, start: number): Edit[] {
  const out: Edit[] = [];
  let number = start;
  for (let index = block.first; index <= block.last; index += 1) {
    const line = doc.line(index);
    const mark = ORDERED.exec(line.text);
    // 子列表的条目是另一块，行号范围里会碰到，跳过去别把它的编号也改了
    if (!mark || mark[1] !== block.indent) continue;
    const from = line.from + block.indent.length;
    const to = from + mark[2].length;
    if (mark[2] !== String(number)) out.push({ from, to, insert: String(number) });
    number += 1;
  }
  return out;
}

/** 一块的首号：`3.` 开头的列表重排后仍然从 3 起。 */
function startNumber(doc: Text, block: OrderedBlock | null): number {
  if (!block) return 1;
  const mark = ORDERED.exec(doc.line(block.first).text);
  return mark ? Number(mark[2]) : 1;
}

/** 落点常常停在"下一行的行首"（空白行），往回看一格才是目标列表。 */
function blockNear(doc: Text, pos: number): OrderedBlock | null {
  return orderedBlock(doc, pos) ?? (pos > 0 ? orderedBlock(doc, pos - 1) : null);
}

/** 搬动一段文本要改哪里：`[from, to)` 整段删掉，插到 `at`。
 *
 *  末尾那一行有换行就一起吃进来，否则插到别处会跟上一条粘成一行；文档最后一行
 *  没有换行，这时只搬正文。落点落在自己这一段里等于原地不动，返回 null。
 *  `anchor` 是搬完之后这一段在新文档里的起点，光标落在那儿。 */
export function movePlan(
  from: number,
  to: number,
  at: number,
  length: number,
): { cut: number; anchor: number; newline: boolean } | null {
  const newline = to < length;
  const cut = newline ? to + 1 : to;
  if (at >= from && at <= cut) return null;
  return { cut, newline, anchor: at > cut ? at - (cut - from) : at };
}

/** 搬完之后要改哪些编号：落点那一块与来源那一块各重排一次。
 *
 *  起始号取**搬之前**那块的首号，`3.` 开头的列表不会被压回 1；
 *  同一次搬动里两块可能是同一块（列表内换位），按首行去重。
 *  坐标：`moved` 把原文档搬到 `after`，`plan.at` 是原文档里的落点。 */
export function renumberAfterMove(
  state: EditorState,
  from: number,
  moved: ChangeSet,
  after: Text,
  plan: { at: number; anchor: number },
): Edit[] {
  const spots = [
    { pos: plan.anchor, start: startNumber(state.doc, blockNear(state.doc, plan.at)) },
    { pos: moved.mapPos(from, -1), start: startNumber(state.doc, orderedBlock(state.doc, from)) },
  ];

  const out: Edit[] = [];
  const seen = new Set<number>();
  for (const spot of spots) {
    const block = orderedBlock(after, spot.pos);
    if (!block || seen.has(block.first)) continue;
    seen.add(block.first);
    out.push(...renumberBlock(after, block, spot.start));
  }
  return out.sort((a, b) => a.from - b.from);
}
