/** 单元格里的行内格式：Markdown ⇄ DOM。
 *
 *  以前单元格是纯文本：`**粗**` 原样显示，工具栏的粗体也落不进去——它改的是
 *  编辑器选区，而焦点在 contenteditable 里。这里把标记变成
 *  `<strong>` / `<em>` / `<code>` / `<del>` / `<a>`，写回时再序列化回 Markdown；
 *  选区的判定与格式化动作在 `domFormat.ts`。 */

/** 行内标记 → 元素。顺序有讲究：`***` 要在 `**` 前面，否则粗体会被当成两层斜体。 */
const TOKEN =
  /(\*\*\*[\s\S]+?\*\*\*|___[\s\S]+?___|\*\*[\s\S]+?\*\*|__[\s\S]+?__|~~[\s\S]+?~~|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\n]+?\*|_[^_\n]+?_)/g;

/** 格式动作 → 单元格里承载它的标签。`domFormat.ts` 与工具栏共用这一张表。 */
export const TAGS = {
  bold: "strong",
  italic: "em",
  code: "code",
  strike: "del",
} as const;

export type InlineAction = keyof typeof TAGS;

function element(tag: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

/** 嵌套标记（粗体里的斜体、链接里的粗体）递归铺开，写回后再读回来才不丢样式。 */
function nested(tag: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  renderInline(node, text);
  return node;
}

function tokenNode(token: string): Node {
  if (token.startsWith("***") || token.startsWith("___")) {
    const strong = document.createElement("strong");
    strong.append(nested("em", token.slice(3, -3)));
    return strong;
  }
  if (token.startsWith("**")) return nested("strong", token.slice(2, -2));
  if (token.startsWith("__")) return nested("strong", token.slice(2, -2));
  if (token.startsWith("~~")) return nested("del", token.slice(2, -2));
  if (token.startsWith("`")) return element("code", token.slice(1, -1));
  if (token.startsWith("[")) {
    const match = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
    if (match) {
      const link = nested("a", match[1]);
      link.setAttribute("href", match[2]);
      return link;
    }
    return document.createTextNode(token);
  }
  if (token.startsWith("*")) return nested("em", token.slice(1, -1));
  return nested("em", token.slice(1, -1));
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

/** 元素里有没有斜体：粗体里嵌斜体时用 `__` 包粗体，避免拼出 `***` 这种
 *  外层正则不好拆的边界（`__*a*cd__` 解析得回来，`***a*cd**` 在表格解析器里不行）。 */
function hasItalic(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (tag === "EM" || tag === "I") return true;
  return [...node.childNodes].some(hasItalic);
}

/** DOM → Markdown。 */
function serializeNode(node: Node, inBold: boolean): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement)) return node.textContent ?? "";

  const bold = inBold || isBold(node);
  const inner = [...node.childNodes].map((child) => serializeNode(child, bold)).join("");
  const tag = node.tagName;

  if (tag === "BR") return " ";
  if (tag === "A") return `[${inner}](${node.getAttribute("href") ?? ""})`;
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
