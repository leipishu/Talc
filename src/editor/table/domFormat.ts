/** 表格单元格里的行内格式：选区判定、选中态、加/去标记。
 *
 *  单元格是 contenteditable，选区属于浏览器而不是 CodeMirror，所以这一层
 *  只认 `window.getSelection()`：工具栏与右键菜单的"当前样式"从这里读，
 *  格式化动作也直接改单元格 DOM。
 *
 *  改 DOM 不走 Range 拆标签（选区落在一个标签内部时 extractContents 不会
 *  拆开外层标签，取消格式会失效），而是先把单元格读成"字符段 + 格式位"的
 *  模型，按选区改标志位，再重建 DOM——与编辑器 `inlineMark` 同一套思路。 */

import type { EditorView } from "@codemirror/view";
import type { FormatAction } from "../format";
import { markPlaceholder, type MarkId } from "../kit/inlineMark";
import { bumpEditTick } from "../kit/tick";
import { TAGS, type InlineAction } from "./inline";

const ACTIONS = Object.keys(TAGS) as InlineAction[];

interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  href: string | null;
  wiki: string | null;
  wikiAlias: string | null;
}

const PLAIN: Omit<Run, "text"> = {
  bold: false,
  italic: false,
  strike: false,
  code: false,
  href: null,
  wiki: null,
  wikiAlias: null,
};

interface CellRange {
  cell: HTMLElement;
  range: Range;
}

function hostOfElement(node: Node | null): HTMLElement | null {
  if (!node) return null;
  const element = node instanceof HTMLElement ? node : node.parentElement;
  const host = element?.closest(".cm-table");
  return host instanceof HTMLElement ? host : null;
}

/** 链接元素 → Run 里的指向。双链读 data，普通链接读 href。 */
function readLink(node: HTMLElement, next: Omit<Run, "text">): void {
  if (node.dataset.wikiTarget) {
    next.wiki = node.dataset.wikiTarget;
    next.wikiAlias = node.dataset.wikiAlias ?? null;
  } else next.href = node.getAttribute("href");
}

/** 当前焦点（或选区）所在的那张表；不在表格里返回 null。 */
function tableHostOf(view: EditorView): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const active = hostOfElement(document.activeElement);
  if (active && view.dom.contains(active)) return active;
  const host = hostOfElement(window.getSelection()?.anchorNode ?? null);
  return host && view.dom.contains(host) ? host : null;
}

function cellOf(node: Node): HTMLElement | null {
  const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
  const cell = element?.closest("td,th");
  return cell instanceof HTMLElement ? cell : null;
}

/** 选区必须完整落在一个单元格里；跨格选区不按行内格式处理。 */
function rangeInCell(host: HTMLElement): CellRange | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const cell = cellOf(range.startContainer);
  if (!cell || cell !== cellOf(range.endContainer) || !host.contains(cell)) return null;
  return { cell, range };
}

function offsetAt(cell: HTMLElement, container: Node, offset: number): number {
  const measure = document.createRange();
  measure.selectNodeContents(cell);
  measure.setEnd(container, offset);
  return measure.toString().length;
}

function locate(cell: HTMLElement, offset: number): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (remaining <= text.length) return { node: text, offset: remaining };
    remaining -= text.length;
  }
  return null;
}

function selectRange(cell: HTMLElement, start: number, end: number): void {
  const a = locate(cell, start);
  const b = locate(cell, end);
  if (!a || !b) return;
  const range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function collect(node: Node, style: Omit<Run, "text">, out: Run[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    if (text) out.push({ ...style, text });
    return;
  }
  if (!(node instanceof HTMLElement)) return;
  const tag = node.tagName.toLowerCase();
  const next = { ...style };
  if (tag === "strong" || tag === "b") next.bold = true;
  else if (tag === "em" || tag === "i") next.italic = true;
  else if (tag === "del" || tag === "s" || tag === "strike") next.strike = true;
  else if (tag === "code") {
    // 行内代码独占：旧 DOM 里若嵌着粗体 / 斜体，按代码优先读取
    next.code = true;
    next.bold = false;
    next.italic = false;
    next.strike = false;
  }
  // 双链的 href 只是 `#wikilink:` 占位，写回时不能用它
  else if (tag === "a") readLink(node, next);
  for (const child of node.childNodes) collect(child, next, out);
}

function readRuns(cell: HTMLElement): Run[] {
  const runs: Run[] = [];
  collect(cell, PLAIN, runs);
  return mergeRuns(runs);
}

function sameStyle(a: Run, b: Run): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.strike === b.strike &&
    a.code === b.code &&
    a.href === b.href &&
    a.wiki === b.wiki &&
    a.wikiAlias === b.wikiAlias
  );
}

function mergeRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = out[out.length - 1];
    if (last && sameStyle(last, run)) last.text += run.text;
    else out.push({ ...run });
  }
  return out;
}

/** 选中的字符是否全部带着这个格式（与编辑器 `markStats === "all"` 同口径）。 */
function allTagged(runs: Run[], start: number, end: number, action: InlineAction): boolean {
  if (end <= start) return false;
  let cursor = 0;
  let seen = false;
  for (const run of runs) {
    const from = cursor;
    const to = cursor + run.text.length;
    cursor = to;
    if (to <= start || from >= end) continue;
    if (action !== "code" && run.code) continue;
    seen = true;
    if (!run[action]) return false;
  }
  return seen;
}

function withFlag(run: Run, action: InlineAction, value: boolean): Run {
  const next = { ...run };
  if (action === "code") {
    next.code = value;
    if (value) {
      next.bold = false;
      next.italic = false;
      next.strike = false;
    }
    return next;
  }
  if (run.code) return next;
  next[action] = value;
  return next;
}

function trimEdges(runs: Run[], start: number, end: number): [number, number] {
  const text = runs.map((run) => run.text).join("");
  let from = start;
  let to = end;
  while (from < to && /\s/.test(text.charAt(from))) from += 1;
  while (to > from && /\s/.test(text.charAt(to - 1))) to -= 1;
  return [from, to];
}

/** 把 [start, end) 上的 `action` 统一改成 `value`，其余字符保持原样。 */
function applyRange(
  runs: Run[],
  start: number,
  end: number,
  action: InlineAction,
  value: boolean,
): Run[] {
  const out: Run[] = [];
  let cursor = 0;
  for (const run of runs) {
    const from = cursor;
    const to = cursor + run.text.length;
    cursor = to;
    if (to <= start || from >= end) {
      out.push(run);
      continue;
    }
    const localStart = Math.max(start, from) - from;
    const localEnd = Math.min(end, to) - from;
    if (localStart > 0) out.push({ ...run, text: run.text.slice(0, localStart) });
    out.push(withFlag({ ...run, text: run.text.slice(localStart, localEnd) }, action, value));
    if (localEnd < run.text.length) out.push({ ...run, text: run.text.slice(localEnd) });
  }
  return mergeRuns(out);
}

/** 在字符偏移 `at` 处插入一段新文本（折叠光标时的占位符）。 */
function insertRun(runs: Run[], at: number, inserted: Run): Run[] {
  const out: Run[] = [];
  let cursor = 0;
  let placed = false;
  for (const run of runs) {
    const from = cursor;
    const to = cursor + run.text.length;
    cursor = to;
    if (!placed && at <= from) {
      out.push(inserted);
      placed = true;
    }
    if (at > from && at < to) {
      const local = at - from;
      out.push({ ...run, text: run.text.slice(0, local) });
      out.push(inserted);
      placed = true;
      out.push({ ...run, text: run.text.slice(local) });
      continue;
    }
    out.push(run);
  }
  if (!placed) out.push(inserted);
  return mergeRuns(out);
}

function wrap(tag: string, child: Node): HTMLElement {
  const element = document.createElement(tag);
  element.append(child);
  return element;
}

function runNode(run: Run): Node {
  let node: Node = document.createTextNode(run.text);
  if (run.code) node = wrap("code", node);
  if (run.strike) node = wrap("del", node);
  if (run.italic) node = wrap("em", node);
  if (run.bold) node = wrap("strong", node);
  if (run.href !== null || run.wiki !== null) {
    const link = document.createElement("a");
    link.dataset.talcLink = "table";
    if (run.wiki !== null) {
      link.className = "cm-wikilink";
      link.dataset.wikiTarget = run.wiki;
      if (run.wikiAlias) link.dataset.wikiAlias = run.wikiAlias;
      link.setAttribute("href", `#wikilink:${encodeURIComponent(run.wiki)}`);
    } else {
      link.className = "cm-link";
      link.setAttribute("href", run.href ?? "");
    }
    link.append(node);
    node = link;
  }
  return node;
}

function writeRuns(cell: HTMLElement, runs: Run[]): void {
  cell.replaceChildren(...runs.map(runNode));
}

/** 表格里选区的当前行内样式；不在表格里返回 null。 */
export function tableActiveFormats(view: EditorView): Set<FormatAction> | null {
  const host = tableHostOf(view);
  if (!host) return null;
  const active = new Set<FormatAction>();
  const found = rangeInCell(host);
  if (!found || found.range.collapsed) return active;
  const start = offsetAt(found.cell, found.range.startContainer, found.range.startOffset);
  const end = offsetAt(found.cell, found.range.endContainer, found.range.endOffset);
  const runs = readRuns(found.cell);
  for (const action of ACTIONS) {
    if (allTagged(runs, start, end, action)) active.add(action);
  }
  return active;
}

/** 给单元格里的选区加/去行内标记。返回 false 表示这一下不该由表格接管。
 *  焦点在表格里但动作不支持（链接、标题等）时也吃掉：不能落回编辑器选区，
 *  否则会在表格块首插进一段 Markdown，把表格结构改坏。 */
export function applyTableInline(view: EditorView, action: string): boolean {
  const host = tableHostOf(view);
  if (!host) return false;
  if (!ACTIONS.includes(action as InlineAction)) return true;
  const found = rangeInCell(host);
  if (!found) return true;

  const rawStart = offsetAt(found.cell, found.range.startContainer, found.range.startOffset);
  const rawEnd = offsetAt(found.cell, found.range.endContainer, found.range.endOffset);
  const runs = readRuns(found.cell);
  const id = action as InlineAction;
  const [start, end] = rawStart === rawEnd ? [rawStart, rawEnd] : trimEdges(runs, rawStart, rawEnd);

  if (rawStart === rawEnd) {
    const placeholder = markPlaceholder(id as MarkId);
    const next = insertRun(runs, start, { ...PLAIN, text: placeholder, [id]: true });
    writeRuns(found.cell, next);
    selectRange(found.cell, start, start + placeholder.length);
  } else {
    const next = applyRange(runs, start, end, id, !allTagged(runs, start, end, id));
    writeRuns(found.cell, next);
    selectRange(found.cell, start, end);
  }
  bumpEditTick();
  return true;
}
