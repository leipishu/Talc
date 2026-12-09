/** 行内标记的几何判定：谁包着谁、选区盖住了哪一段、该在哪里断开。
 *
 *  纯函数（只读 EditorState），格式栏的选中态与 `format.ts` 的动作共用同一份判据——
 *  两边各写一套必然漂移，表现就是"按钮亮着、点下去却在加标记"。
 *
 *  选区与标记的关系有五种，工具栏与动作要一一对应：
 *
 *  | 选区                | 例子（`**加粗文字**`） | 工具栏 | 点下去           |
 *  | ------------------- | ---------------------- | ------ | ---------------- |
 *  | 正好是内容          | 选中"加粗文字"         | 亮     | 整段剥离         |
 *  | 落在内容里面        | 选中"粗文"             | 亮     | 只剥选中这一段   |
 *  | 盖住整段（含标记）  | 选中"**加粗文字**"     | 亮     | 整段剥离         |
 *  | 与一段部分重叠      | 选中"文字**"           | 灭     | 并集归一化后加粗 |
 *  | 不相交              | 选中别处               | 灭     | 直接加标记       |
 *
 *  第四种以前会直接再套一层，写出 `****加粗文字****`——这是本次要修的核心。
 */

import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

export interface MarkSpan {
  before: string;
  after: string;
}

/** 标记包裹的内容区间（不含标记本身）。 */
export interface Enclosing {
  contentFrom: number;
  contentTo: number;
}

/** 一段完整的标记（含两侧符号）。 */
export interface MarkRange {
  from: number;
  to: number;
  contentFrom: number;
  contentTo: number;
}

export function isWrapped(doc: string, from: number, to: number, span: MarkSpan): boolean {
  const { before, after } = span;
  if (to <= from) return false;
  if (from < before.length || to + after.length > doc.length) return false;
  if (doc.slice(from - before.length, from) !== before) return false;
  if (doc.slice(to, to + after.length) !== after) return false;

  const marker = before.charAt(0);
  return (
    doc.charAt(from - before.length - 1) !== marker && doc.charAt(to + after.length) !== marker
  );
}

function escaped(text: string, at: number): boolean {
  let count = 0;
  for (let i = at - 1; i >= 0 && text[i] === "\\"; i--) count += 1;
  return count % 2 === 1;
}

/** 开标记：后面不是空白，且前面没有贴着同一个字符（`***` 里的 `**` 不算）。
 *  与 CommonMark 的 flanking 规则同一思路，只是不处理标点细节。 */
function isOpen(text: string, at: number, marker: string): boolean {
  const after = text.charAt(at + marker.length);
  if (!after || /\s/.test(after)) return false;
  return text.charAt(at - 1) !== marker.charAt(0) && !escaped(text, at);
}

/** 收标记：前面不是空白，且后面没有贴着同一个字符。 */
function isClose(text: string, at: number, marker: string): boolean {
  const before = text.charAt(at - 1);
  if (!before || /\s/.test(before)) return false;
  const after = text.charAt(at + marker.length);
  return after !== marker.charAt(0) && !escaped(text, at);
}

/** 一行里成对的标记。开标记入栈、收标记出栈，逐个配对。
 *  同一行里有多段（`**甲** 与 **乙**`）时各算各的。 */
function pairSpans(text: string, mark: MarkSpan): MarkRange[] {
  const out: MarkRange[] = [];
  const { before, after } = mark;
  let open = -1;

  for (let i = 0; i + before.length <= text.length; i += 1) {
    if (!text.startsWith(before, i) || escaped(text, i)) continue;
    if (open < 0) {
      if (isOpen(text, i, before)) open = i;
    } else if (isClose(text, i, after)) {
      out.push({
        from: open,
        to: i + after.length,
        contentFrom: open + before.length,
        contentTo: i,
      });
      open = -1;
    }
    i += before.length - 1;
  }
  return out;
}

/** 选区碰到的所有标记段（含"盖住整段"与"切进一段"）。
 *  行内标记不跨行，所以逐行扫；跨行选区在每行里各找各的。 */
export function spansTouching(
  state: EditorState,
  from: number,
  to: number,
  mark: MarkSpan,
): MarkRange[] {
  const out: MarkRange[] = [];
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(to).number;

  for (let number = first; number <= last; number += 1) {
    const line = state.doc.line(number);
    for (const span of pairSpans(state.sliceDoc(line.from, line.to), mark)) {
      const abs: MarkRange = {
        from: line.from + span.from,
        to: line.from + span.to,
        contentFrom: line.from + span.contentFrom,
        contentTo: line.from + span.contentTo,
      };
      // 只是贴边不算碰到
      if (abs.to <= from || abs.from >= to) continue;
      out.push(abs);
    }
  }
  return out;
}

/** 选区整个落在某个标记的内容里。 */
export function enclosing(
  state: EditorState,
  from: number,
  to: number,
  mark: MarkSpan,
): Enclosing | null {
  if (to <= from) return null;
  const span = spansTouching(state, from, to, mark).find(
    (item) => item.contentFrom <= from && to <= item.contentTo,
  );
  return span ? { contentFrom: span.contentFrom, contentTo: span.contentTo } : null;
}

/** 选区就是这一整段（含两侧符号，两侧最多再带点空白）。
 *
 *  要求"两侧只剩空白"，是为了把「选中了这一段」和「选区里顺带包含了一段」
 *  分开：整段话里有一个加粗词，B 不该亮——亮了点下去只会取消那个词，
 *  跟按钮说的"整段是粗体"对不上。顺带包含的情况走 `spansTouching` 归一化。 */
export function coveredSpan(
  state: EditorState,
  from: number,
  to: number,
  mark: MarkSpan,
): MarkRange | null {
  const span = spansTouching(state, from, to, mark).find(
    (item) => item.from >= from && item.to <= to,
  );
  if (!span) return null;
  const left = state.sliceDoc(from, span.from);
  const right = state.sliceDoc(span.to, to);
  return left.trim() === "" && right.trim() === "" ? span : null;
}

/** 取消只作用于选中段：把这一段的标记断开，两侧各留各自的格式。
 *
 *  两侧的处理不对称，容易写错：
 *  - 那侧**还有正文** → 在选区边界补一个标记（左补收尾、右补开头）；
 *  - 那侧**没有正文**（选区贴住了内容的一端）→ 原来那个标记要**删掉**，
 *    否则它会落单：`**标识动效**` 只取消"动效"时若只补一个 `**`，
 *    得到 `**标识**动效**`，最后那对星号既不开也不收，直接显示成正文——
 *    截图里那两个多余的星号就是这么来的。
 *
 *  两侧都没有正文 = 整段取消，交给 `unwrapExact`，这里返回 null。 */
export interface MarkSplit {
  changes: { from: number; to?: number; insert: string }[];
  anchor: number;
  head: number;
}

export function splitMark(
  from: number,
  to: number,
  span: Enclosing,
  mark: MarkSpan,
): MarkSplit | null {
  const leftEmpty = from <= span.contentFrom;
  const rightEmpty = to >= span.contentTo;
  if (leftEmpty && rightEmpty) return null;

  const changes: MarkSplit["changes"] = [];
  if (leftEmpty) {
    const start = span.contentFrom - mark.before.length;
    changes.push({ from: start, to: span.contentFrom, insert: "" });
  } else {
    changes.push({ from, insert: mark.after });
  }
  if (rightEmpty) {
    changes.push({ from: span.contentTo, to: span.contentTo + mark.after.length, insert: "" });
  } else {
    changes.push({ from: to, insert: mark.before });
  }

  // 左边删了标记时整段文字左移；左边只插标记时右移。右侧的增删都在选区之后，不影响。
  const shift = leftEmpty ? -mark.before.length : mark.after.length;
  return { changes, anchor: from + shift, head: to + shift };
}

/** 去掉一段文字里同类标记（对称标记，`before === after`）。 */
export function stripMarks(text: string, mark: MarkSpan): string {
  const marker = mark.before;
  let out = "";
  for (let i = 0; i < text.length;) {
    if (text.startsWith(marker, i) && !escaped(text, i)) {
      i += marker.length;
      continue;
    }
    out += text.charAt(i);
    i += 1;
  }
  return out;
}

/** 链接：`[文字](url)` 与 `[[双链]]`。两者都不是对称标记，
 *  取消时要整段换成文字，不能只删两侧符号（那样会剩下 `url)`）。 */
export interface LinkSpan {
  kind: "md" | "wiki";
  /** 整个链接，含标记 */
  from: number;
  to: number;
  /** 链接文字 */
  labelFrom: number;
  labelTo: number;
  /** 指向：md 是 URL，双链是目标段；快捷引用没有 URL 时为 -1 */
  targetFrom: number;
  targetTo: number;
}

const WIKI = /!?\[\[([^\]\n]+)\]\]/g;

function wikiSpan(state: EditorState, from: number, to: number): LinkSpan | null {
  const line = state.doc.lineAt(from);
  WIKI.lastIndex = 0;
  for (;;) {
    const match = WIKI.exec(line.text);
    if (!match) return null;
    const start = line.from + match.index;
    const end = start + match[0].length;
    if (end <= from || start >= to) continue;
    const inner = match[1];
    const bar = inner.indexOf("|");
    // 显示的是别名那一半；没有别名就是目标本身
    const label = bar < 0 ? inner : inner.slice(bar + 1);
    const labelFrom = start + 2 + (bar < 0 ? 0 : bar + 1);
    return {
      kind: "wiki",
      from: start,
      to: end,
      labelFrom,
      labelTo: labelFrom + label.length,
      targetFrom: start + 2,
      targetTo: start + 2 + (bar < 0 ? inner.length : bar),
    };
  }
}

export function linkSpan(state: EditorState, from: number, to: number): LinkSpan | null {
  // 光标位置也当作一个点来查：点链接时传进来的就是 from === to
  const end = to > from ? to : from + 1;

  const wiki = wikiSpan(state, from, end);
  if (wiki) return wiki;

  let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1);
  while (node && node.name !== "Link") node = node.parent;
  if (!node) return null;
  if (node.to <= from || node.from >= end) return null;

  const url = node.getChild("URL");
  return {
    kind: "md",
    from: node.from,
    to: node.to,
    labelFrom: node.from + 1,
    // `](` 占两个字符：URL 起点往前退两位就是文字的结尾
    labelTo: url ? url.from - 2 : node.to - 1,
    targetFrom: url?.from ?? -1,
    targetTo: url?.to ?? -1,
  };
}
