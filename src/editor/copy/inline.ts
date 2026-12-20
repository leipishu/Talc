import type { SyntaxNode } from "@lezer/common";
import {
  appendInlines,
  clipped,
  intersects,
  pushText,
  rawAt,
  type Inline,
  type ParseCtx,
} from "./model";

/** 只负责标记符号的节点：不产出内容，跳过即可。 */
const MARKUP = new Set([
  "HeaderMark",
  "EmphasisMark",
  "StrikethroughMark",
  "CodeMark",
  "CodeInfo",
  "LinkMark",
  "LinkLabel",
  "LinkTitle",
  "QuoteMark",
  "TableDelimiter",
]);

const EMPHASIS: Record<string, "strong" | "em" | "del"> = {
  StrongEmphasis: "strong",
  Emphasis: "em",
  Strikethrough: "del",
};

/** 语法树里的叶子节点：交给 handleAtom 单独处理，不能按"有子节点就递归"对待
 *  （InlineCode 自带 CodeMark 子节点，递归会把反引号一起吐出来）。 */
const ATOMS = new Set([
  "Link",
  "Image",
  "Autolink",
  "URL",
  "InlineCode",
  "HTMLTag",
  "Escape",
  "Entity",
  "HardBreak",
  "TaskMarker",
]);

function findChild(node: SyntaxNode, name: string): SyntaxNode | null {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.type.name === name) return child;
  }
  return null;
}

function decodeEntity(raw: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
  };
  const match = /^&(#x[0-9a-f]+|#\d+|[a-z]+);$/i.exec(raw);
  if (!match) return raw;
  const body = match[1];
  if (!body.startsWith("#")) return named[body.toLowerCase()] ?? raw;
  const hex = body[1] === "x" || body[1] === "X";
  const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return raw;
  return String.fromCodePoint(code);
}

function inlineCodeText(node: SyntaxNode, ctx: ParseCtx): string {
  const raw = rawAt(ctx, node.from, node.to);
  const match = /^(`+)([\s\S]*?)\1$/.exec(raw);
  const tick = match ? match[1].length : 0;
  const text =
    match && ctx.clip.from <= node.from && ctx.clip.to >= node.to
      ? match[2]
      : clipped(ctx, node.from + tick, node.to - tick);
  return text.replace(/\r?\n/g, " ");
}

function removeTrailingBracket(out: Inline[]): void {
  const last = out[out.length - 1];
  if (!last || last.type !== "text" || !last.text.endsWith("[")) return;
  last.text = last.text.slice(0, -1);
  if (!last.text) out.pop();
}

function wikiLabel(raw: string): string | null {
  if (!raw.startsWith("[") || !raw.endsWith("]")) return null;
  const inner = raw.slice(1, -1);
  const pipe = inner.indexOf("|");
  return (pipe >= 0 ? inner.slice(pipe + 1) : inner).trim();
}

function handleLink(node: SyntaxNode, ctx: ParseCtx, out: Inline[], skipClose: boolean): boolean {
  const raw = rawAt(ctx, node.from, node.to);
  const before = node.from > 0 ? ctx.state.sliceDoc(node.from - 1, node.from) : "";
  const after = node.to < ctx.state.doc.length ? ctx.state.sliceDoc(node.to, node.to + 1) : "";
  // `[[目标|别名]]`：Lezer 只把内层 `[目标|别名]` 读成 Link，外层方括号是普通文本
  if (before === "[" && after === "]") {
    const label = wikiLabel(raw);
    if (label !== null) {
      removeTrailingBracket(out);
      pushText(out, label);
      return true;
    }
  }
  const url = findChild(node, "URL");
  if (url) {
    out.push({
      type: "link",
      href: rawAt(ctx, url.from, url.to),
      children: parseInlines(node, ctx, true),
    });
    return skipClose;
  }
  // 脚注引用 `[^1]` 与提示块标记 `[!NOTE]` 都是"无地址的快捷链接"，保留原样
  if (raw.startsWith("[^") || !findChild(node, "LinkLabel")) {
    pushText(out, clipped(ctx, node.from, node.to));
    return skipClose;
  }
  // 引用式链接 `[文字][id]`：只留可见文字，丢掉 `[id]`
  appendInlines(out, parseInlines(node, ctx, false));
  return skipClose;
}

function handleImage(node: SyntaxNode, ctx: ParseCtx, out: Inline[]): void {
  const raw = rawAt(ctx, node.from, node.to);
  const wiki = /^!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(raw);
  if (wiki) {
    out.push({ type: "image", src: wiki[1].trim(), alt: "" });
    return;
  }
  const normal = /^!\[([\s\S]*?)\]\(\s*<?([^\s)>]+)>?(?:\s+["'][\s\S]*?["'])?\s*\)$/.exec(raw);
  if (normal) {
    const alt = normal[1].replace(/[*_~`]/g, "").trim();
    out.push({ type: "image", src: normal[2], alt });
    return;
  }
  pushText(out, clipped(ctx, node.from, node.to));
}

function handleTextAtom(node: SyntaxNode, ctx: ParseCtx, out: Inline[]): boolean {
  const name = node.type.name;
  if (name === "Autolink" || name === "URL") {
    const url = name === "Autolink" ? findChild(node, "URL") : node;
    const href = url ? clipped(ctx, url.from, url.to) : "";
    if (href) out.push({ type: "link", href, children: [{ type: "text", text: href }] });
    return false;
  }
  if (name === "InlineCode") {
    out.push({ type: "code", text: inlineCodeText(node, ctx) });
    return false;
  }
  if (name === "HTMLTag") {
    const html = clipped(ctx, node.from, node.to);
    if (/^<br\s*\/?>$/i.test(html)) out.push({ type: "break" });
    else if (html) out.push({ type: "html", html });
    return false;
  }
  if (name === "Escape") {
    pushText(out, clipped(ctx, node.from, node.to).replace(/^\\(.)/s, "$1"));
    return false;
  }
  if (name === "Entity") {
    pushText(out, decodeEntity(clipped(ctx, node.from, node.to)));
    return false;
  }
  if (name === "HardBreak") {
    out.push({ type: "break" });
    return false;
  }
  if (name === "TaskMarker") {
    const checked = /x/i.test(rawAt(ctx, node.from, node.to));
    pushText(out, checked ? "☑" : "☐");
    return false;
  }
  return false;
}

function handleAtom(node: SyntaxNode, ctx: ParseCtx, out: Inline[]): boolean {
  const name = node.type.name;
  if (name === "Link") return handleLink(node, ctx, out, false);
  if (name === "Image") {
    handleImage(node, ctx, out);
    return false;
  }
  return handleTextAtom(node, ctx, out);
}

function parseInlineNode(
  child: SyntaxNode,
  ctx: ParseCtx,
  out: Inline[],
  skipUrl: boolean,
): boolean {
  const name = child.type.name;
  if (MARKUP.has(name)) return false;
  if (!intersects(child, ctx.clip)) return false;
  if (skipUrl && name === "URL") return false;
  const mark = EMPHASIS[name];
  if (mark) {
    const children = parseInlines(child, ctx, skipUrl);
    if (children.length > 0) out.push({ type: mark, children });
    return false;
  }
  if (ATOMS.has(name)) return handleAtom(child, ctx, out);
  if (child.firstChild) {
    appendInlines(out, parseInlines(child, ctx, skipUrl));
    return false;
  }
  pushText(out, clipped(ctx, child.from, child.to));
  return false;
}

function pushGap(
  out: Inline[],
  from: number,
  to: number,
  ctx: ParseCtx,
  dropClose: boolean,
): boolean {
  let text = clipped(ctx, from, to);
  if (dropClose && text.startsWith("]")) text = text.slice(1);
  if (text) pushText(out, text);
  return false;
}

/** 把语法树节点的可见内容收成行内模型；`skipUrl` 用于链接内部，避免把地址再吐一遍。 */
export function parseInlines(node: SyntaxNode, ctx: ParseCtx, skipUrl = false): Inline[] {
  const out: Inline[] = [];
  let pos = node.from;
  let dropClose = false;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    dropClose = pushGap(out, pos, child.from, ctx, dropClose);
    if (intersects(child, ctx.clip)) {
      if (child.type.name === "Link") dropClose = handleLink(child, ctx, out, dropClose);
      else parseInlineNode(child, ctx, out, skipUrl);
    }
    pos = child.to;
  }
  pushGap(out, pos, node.to, ctx, dropClose);
  return out;
}
