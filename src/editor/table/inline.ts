/** 单元格里的行内格式：Markdown ⇄ DOM。
 *
 *  以前单元格是纯文本：`**粗**` 原样显示，工具栏的粗体也落不进去——它改的是
 *  编辑器选区，而焦点在 contenteditable 里。这里把标记变成
 *  `<strong>` / `<em>` / `<code>` / `<del>` / `<a>`，写回时再序列化回 Markdown；
 *  选区的判定与格式化动作在 `domFormat.ts`。
 *
 *  链接必须复用正文的 `.cm-link` / `.cm-wikilink`：表格也是编辑器的一部分，
 *  同一段 `[文字](地址)` 停在表里和表外该是同一种颜色、同一种点击口径。 */

import type { WikiLinkHooks } from "../linkEdit";

/** 表格链接需要的上下文。双链行为由笔记侧注入，编辑器核心不直接依赖笔记。 */
export interface TableLinkOptions {
  /** 直观模式左键改地址；混合模式左键只落光标 */
  editable: boolean;
  path: string;
  wiki: WikiLinkHooks | null;
}

export const NO_TABLE_LINKS: TableLinkOptions = { editable: false, path: "", wiki: null };

/** 行内标记 → 元素。顺序有讲究：`***` 要在 `**` 前面，否则粗体会被当成两层斜体。
 *  `(?<!!)` 把 `![[…]]` 留给嵌入语法：表格里不该把这半个嵌入变成双链。 */
export const INLINE_TOKEN =
  /(\*\*\*[\s\S]+?\*\*\*|___[\s\S]+?___|\*\*[\s\S]+?\*\*|__[\s\S]+?__|~~[\s\S]+?~~|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|(?<!!)\[\[[^\]\n]+\]\]|\*[^*\n]+?\*|_[^_\n]+?_)/g;

/** 格式动作 → 单元格里承载它的标签。`domFormat.ts` 与工具栏共用这一张表。 */
export const TAGS = {
  bold: "strong",
  italic: "em",
  code: "code",
  strike: "del",
} as const;

export type InlineAction = keyof typeof TAGS;

export interface TableLink {
  kind: "md" | "wiki";
  target: string;
  label: string;
}

/** 解析一条链接 token。纯函数：渲染与单测共用，避免两边各写一套正则。 */
export function parseTableLink(token: string): TableLink | null {
  if (token.startsWith("[[")) {
    const inner = token.slice(2, -2);
    const bar = inner.indexOf("|");
    const target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
    const alias = bar < 0 ? "" : inner.slice(bar + 1).trim();
    return { kind: "wiki", target, label: alias || target };
  }
  const match = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
  return match ? { kind: "md", target: match[2], label: match[1] } : null;
}

function element(tag: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

/** 嵌套标记（粗体里的斜体、链接里的粗体）递归铺开，写回后再读回来才不丢样式。 */
function nested(tag: string, text: string, opts: TableLinkOptions): HTMLElement {
  const node = document.createElement(tag);
  renderInline(node, text, opts);
  return node;
}

/** 正文用 `.cm-link` / `.cm-wikilink` 标记链接，表格里也直接用同一组类。
 *  `data-talc-link` 让全局链接守卫知道这条点击该交给表格自己处理。 */
function linkNode(link: TableLink, opts: TableLinkOptions): Node {
  if (link.kind === "wiki" && !opts.wiki) return document.createTextNode(`[[${link.target}]]`);

  const anchor = document.createElement("a");
  anchor.dataset.talcLink = "table";
  if (link.kind === "wiki" && opts.wiki) {
    const resolved = opts.wiki.resolved(link.target, opts.path);
    anchor.className = resolved ? "cm-wikilink" : "cm-wikilink cm-wikilink--missing";
    anchor.dataset.wikiTarget = link.target;
    if (link.label !== link.target) anchor.dataset.wikiAlias = link.label;
    anchor.setAttribute("href", `#wikilink:${encodeURIComponent(link.target)}`);
  } else {
    anchor.className = "cm-link";
    anchor.setAttribute("href", link.target);
  }
  renderInline(anchor, link.label, opts);
  return anchor;
}

function tokenNode(token: string, opts: TableLinkOptions): Node {
  if (token.startsWith("***") || token.startsWith("___")) {
    const strong = document.createElement("strong");
    strong.append(nested("em", token.slice(3, -3), opts));
    return strong;
  }
  if (token.startsWith("**")) return nested("strong", token.slice(2, -2), opts);
  if (token.startsWith("__")) return nested("strong", token.slice(2, -2), opts);
  if (token.startsWith("~~")) return nested("del", token.slice(2, -2), opts);
  if (token.startsWith("`")) return element("code", token.slice(1, -1));
  const link = parseTableLink(token);
  if (link) return linkNode(link, opts);
  if (token.startsWith("*")) return nested("em", token.slice(1, -1), opts);
  return nested("em", token.slice(1, -1), opts);
}

/** 把 Markdown 文本铺进单元格。 */
export function renderInline(cell: HTMLElement, text: string, opts: TableLinkOptions): void {
  cell.replaceChildren();
  if (!text) return;

  let last = 0;
  for (const match of text.matchAll(INLINE_TOKEN)) {
    const at = match.index ?? 0;
    if (at > last) cell.append(text.slice(last, at));
    cell.append(tokenNode(match[0], opts));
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

/** 元素里有没有斜体：粗体里嵌斜体时用 `__` 包粗体，避免拼出 `***` 这种
 *  外层正则不好拆的边界（`__*a*cd__` 解析得回来，`***a*cd**` 在表格解析器里不行）。 */
function hasItalic(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (tag === "EM" || tag === "I") return true;
  return [...node.childNodes].some(hasItalic);
}

/** 链接 DOM → Markdown：双链保留 `[[目标|别名]]`，普通链接保留 `[文字](地址)`。 */
function linkMarkdown(node: HTMLElement, inner: string): string {
  const wiki = node.dataset.wikiTarget;
  if (!wiki) return `[${inner}](${node.getAttribute("href") ?? ""})`;
  return node.dataset.wikiAlias ? `[[${wiki}|${node.dataset.wikiAlias}]]` : `[[${wiki}]]`;
}

/** DOM → Markdown。 */
function serializeNode(node: Node, inBold: boolean): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement)) return node.textContent ?? "";

  const bold = inBold || isBold(node);
  const inner = [...node.childNodes].map((child) => serializeNode(child, bold)).join("");
  const tag = node.tagName;

  if (tag === "BR") return " ";
  if (tag === "A") return linkMarkdown(node, inner);
  if (tag === "CODE") return `\`${node.textContent ?? ""}\``;
  if ((tag === "STRONG" || tag === "B") && hasItalic(node)) return `__${inner}__`;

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
