/** 单元格里的行内格式：Markdown ⇄ DOM，以及"给选区加/去标记"。
 *
 *  以前单元格是纯文本：`**粗**` 原样显示，工具栏的粗体也落不进去——它改的是
 *  编辑器选区，而焦点在 contenteditable 里。这里把两件事补上：
 *  渲染时把标记变成 `<strong>` / `<em>` / `<code>` / `<del>` / `<a>`，
 *  写回时再序列化回 Markdown；格式化动作直接在 DOM 选区上做。 */

import type { EditorView } from "@codemirror/view";

/** 行内标记 → 元素。顺序有讲究：`**` 要在 `*` 前面，否则粗体会被当成两层斜体。 */
const TOKEN =
  /(\*\*[\s\S]+?\*\*|__[\s\S]+?__|~~[\s\S]+?~~|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\n]+?\*|_[^_\n]+?_)/g;

const TAGS: Record<string, string> = {
  bold: "strong",
  italic: "em",
  code: "code",
  strike: "del",
};

function element(tag: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function tokenNode(token: string): Node {
  if (token.startsWith("**")) return element("strong", token.slice(2, -2));
  if (token.startsWith("__")) return element("strong", token.slice(2, -2));
  if (token.startsWith("~~")) return element("del", token.slice(2, -2));
  if (token.startsWith("`")) return element("code", token.slice(1, -1));
  if (token.startsWith("[")) {
    const match = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
    if (match) {
      const link = document.createElement("a");
      link.textContent = match[1];
      link.setAttribute("href", match[2]);
      return link;
    }
    return document.createTextNode(token);
  }
  if (token.startsWith("*")) return element("em", token.slice(1, -1));
  return element("em", token.slice(1, -1));
}

/** 把 Markdown 文本铺进单元格。 */
export function renderInline(cell: HTMLElement, text: string): void {
  cell.replaceChildren();
  if (!text) return;

  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const at = match.index ?? 0;
    if (at > last) cell.append(text.slice(last, at));
    cell.append(tokenNode(match[0]));
    last = at + match[0].length;
  }
  if (last < text.length) cell.append(text.slice(last));
}

function isBold(node: Node): boolean {
  return node instanceof HTMLElement && (node.tagName === "STRONG" || node.tagName === "B");
}

/** 元素 → 两侧标记。`BR` 与链接单独处理，不在这张表里。 */
const WRAP: Record<string, [string, string]> = {
  STRONG: ["**", "**"],
  B: ["**", "**"],
  EM: ["*", "*"],
  I: ["*", "*"],
  DEL: ["~~", "~~"],
  S: ["~~", "~~"],
  STRIKE: ["~~", "~~"],
};

/** DOM → Markdown。粗体里再嵌斜体时用 `_`，避免出现 `***` 这种解析不回来的写法。 */
function serializeNode(node: Node, inBold: boolean): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement)) return node.textContent ?? "";

  const bold = inBold || isBold(node);
  const inner = [...node.childNodes].map((child) => serializeNode(child, bold)).join("");
  const tag = node.tagName;

  if (tag === "BR") return " ";
  if (tag === "A") return `[${inner}](${node.getAttribute("href") ?? ""})`;
  if (tag === "CODE") return `\`${node.textContent ?? ""}\``;
  if ((tag === "EM" || tag === "I") && bold) return `_${inner}_`;

  const wrap = WRAP[tag];
  return wrap ? `${wrap[0]}${inner}${wrap[1]}` : inner;
}

export function serializeInline(cell: Node): string {
  return [...cell.childNodes]
    .map((child) => serializeNode(child, false))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/** 当前焦点所在的那张表。焦点不在单元格里就返回 null，编辑器照旧走原路径。 */
function tableHostOf(view: EditorView): HTMLElement | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return null;
  const host = active.closest(".cm-table");
  return host instanceof HTMLElement && view.dom.contains(host) ? host : null;
}

function cellOf(node: Node): HTMLElement | null {
  const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
  const cell = element?.closest("td,th");
  return cell instanceof HTMLElement ? cell : null;
}

function ancestorTag(node: Node, tag: string, stop: HTMLElement): HTMLElement | null {
  let current: Node | null = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
  while (current && current !== stop) {
    if (current instanceof HTMLElement && current.tagName.toLowerCase() === tag) return current;
    current = current.parentNode;
  }
  return null;
}

function select(node: Node): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function unwrap(element: HTMLElement): void {
  const parent = element.parentNode;
  if (!parent) return;
  const first = element.firstChild;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  parent.removeChild(element);
  if (!first) return;

  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(element.previousSibling ?? first);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function wrap(range: Range, tag: string): void {
  const element = document.createElement(tag);
  try {
    range.surroundContents(element);
  } catch {
    element.append(range.extractContents());
    range.insertNode(element);
  }
  select(element);
}

/** 给单元格里的选区加/去行内标记。返回 false 表示这一下不该由表格接管。 */
export function applyTableInline(view: EditorView, action: string): boolean {
  const tag = TAGS[action];
  if (!tag || !tableHostOf(view)) return false;

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;

  const range = selection.getRangeAt(0);
  const cell = cellOf(range.commonAncestorContainer);
  if (!cell) return false;

  const existing = ancestorTag(range.commonAncestorContainer, tag, cell);
  if (existing) unwrap(existing);
  else wrap(range, tag);
  return true;
}
