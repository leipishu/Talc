/** 选区外面是否已经包着某个行内标记。纯函数，供格式栏与右键菜单判断选中态。
 *
 *  判据与 `format.ts` 的 `wrap` 保持一致（含"外侧还贴着同一个符号就不算"那一条），
 *  否则会出现"按钮亮着、点下去却是在加标记"的错位。
 *
 *  两种命中方式：
 *  1. **正好包住**（`isWrapped`）：`**粗体**` 选中"粗体"；
 *  2. **落在里面**（`enclosing`）：`**粗体文字**` 只选中"体文"。
 *     用户选了加粗段的一部分，工具栏必须还亮着——否则他以为自己点的是"取消"。
 */

import type { EditorState } from "@codemirror/state";

export interface MarkSpan {
  before: string;
  after: string;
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

/** 标记包裹的内容区间（不含标记本身）。 */
export interface Enclosing {
  contentFrom: number;
  contentTo: number;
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

function findOpen(text: string, at: number, marker: string): number {
  for (let i = Math.min(at, text.length) - marker.length; i >= 0; i -= 1) {
    if (text.startsWith(marker, i) && isOpen(text, i, marker)) return i;
  }
  return -1;
}

function findClose(text: string, at: number, marker: string): number {
  for (let i = Math.max(0, at); i <= text.length - marker.length; i += 1) {
    if (text.startsWith(marker, i) && isClose(text, i, marker)) return i;
  }
  return -1;
}

/** 取消只作用于选中段：在选区两端断开标记，两侧各留一半。
 *  选区已经贴住标记内侧的那一边就不用再插一个。 */
export interface MarkSplit {
  changes: { from: number; insert: string }[];
  anchor: number;
  head: number;
}

/** 取消只作用于选中段：在选区两端断开标记，两侧各留一半。
 *  选区已经贴住标记内侧的那一边就不用再插一个。 */
export interface MarkSplit {
  changes: { from: number; insert: string }[];
  anchor: number;
  head: number;
}

export function splitMark(
  from: number,
  to: number,
  span: Enclosing,
  mark: MarkSpan,
): MarkSplit | null {
  const changes: { from: number; insert: string }[] = [];
  const shift = from > span.contentFrom ? mark.before.length : 0;
  if (shift) changes.push({ from, insert: mark.before });
  if (to < span.contentTo) changes.push({ from: to, insert: mark.after });
  if (changes.length === 0) return null;
  return { changes, anchor: from + shift, head: to + shift };
}

/** 选区整个落在某个标记里面时，返回那个标记包裹的内容区间。
 *
 *  只看同一行：行内标记本来就不跨行，跨行的选区也没有"这一段是粗体"可言。
 *  中间已经出现过收尾标记就判为不在里面——否则 `**甲** 中间 **乙**` 里
 *  选中"中间"会被当成夹在两个粗体之间的粗体。 */
export function enclosing(
  state: EditorState,
  from: number,
  to: number,
  span: MarkSpan,
): Enclosing | null {
  if (to <= from) return null;
  const line = state.doc.lineAt(from);
  if (state.doc.lineAt(to).number !== line.number) return null;

  const text = state.sliceDoc(line.from, line.to);
  const start = from - line.from;
  const end = to - line.from;

  const open = findOpen(text, start, span.before);
  if (open < 0) return null;
  const contentFrom = open + span.before.length;
  if (contentFrom > start) return null;
  if (text.slice(contentFrom, start).includes(span.after)) return null;

  const close = findClose(text, end, span.after);
  if (close < 0 || close < end) return null;

  return { contentFrom: line.from + contentFrom, contentTo: line.from + close };
}
