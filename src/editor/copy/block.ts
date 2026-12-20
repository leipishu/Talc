import type { SyntaxNode } from "@lezer/common";
import { parseInlines } from "./inline";
import type { ContainerBlock } from "../../doc/containers";
import {
  clipped,
  intersects,
  type Align,
  type Block,
  type CalloutKind,
  type Inline,
  type ParseCtx,
} from "./model";

const CALLOUT = /^\s{0,3}>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i;

function calloutKind(node: SyntaxNode, ctx: ParseCtx): CalloutKind | null {
  const line = ctx.state.doc.lineAt(node.from).text;
  const match = CALLOUT.exec(line);
  return match ? (match[1].toLowerCase() as CalloutKind) : null;
}

/** 提示块首行的 `[!KIND]` 在语法树里是普通文本（或快捷链接），
 *  只把第一个段落开头的标记剪掉，保留同行后面的正文。 */
function stripCalloutMarker(blocks: Block[], kind: CalloutKind): void {
  const first = blocks.find((block) => block.type === "para");
  if (!first || first.type !== "para") return;
  const head = first.children[0];
  if (!head || head.type !== "text") return;
  const cleaned = head.text.replace(new RegExp(`^\\[!${kind}\\]\\s*`, "i"), "");
  if (cleaned) head.text = cleaned;
  else first.children.shift();
}

function headingBlock(node: SyntaxNode, ctx: ParseCtx): Block {
  const level = Number(node.type.name.slice(-1));
  return { type: "heading", level, children: parseInlines(node, ctx) };
}

function quoteBlock(node: SyntaxNode, ctx: ParseCtx): Block {
  const kind = calloutKind(node, ctx);
  const blocks = parseBlocks(node, ctx);
  if (kind) stripCalloutMarker(blocks, kind);
  return { type: "quote", callout: kind, blocks };
}

function firstListMark(node: SyntaxNode): SyntaxNode | null {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.type.name !== "ListItem") continue;
    for (let item = child.firstChild; item; item = item.nextSibling) {
      if (item.type.name === "ListMark") return item;
    }
  }
  return null;
}

function listBlock(node: SyntaxNode, ctx: ParseCtx, ordered: boolean): Block {
  const items: Block[][] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.type.name !== "ListItem" || !intersects(child, ctx.clip)) continue;
    items.push(parseBlocks(child, ctx));
  }
  let start = 1;
  if (ordered) {
    const mark = firstListMark(node);
    const raw = mark ? ctx.state.sliceDoc(mark.from, mark.to) : "";
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) start = parsed;
  }
  return { type: "list", ordered, start, items };
}

function codeBlock(node: SyntaxNode, ctx: ParseCtx): Block {
  if (node.type.name !== "FencedCode") {
    const raw = clipped(ctx, node.from, node.to);
    const text = raw
      .split("\n")
      .map((line) => line.replace(/^(?: {4}|\t)/, ""))
      .join("\n");
    return { type: "code", lang: "", text: text.replace(/\n+$/, "") };
  }
  let text = "";
  let lang = "";
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.type.name === "CodeText") text += clipped(ctx, child.from, child.to);
    else if (child.type.name === "CodeInfo") lang = clipped(ctx, child.from, child.to).trim();
  }
  return { type: "code", lang, text: text.replace(/\n+$/, "") };
}

function parseAlign(raw: string): Align[] {
  const tokens = raw
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
  return tokens.map((token) => {
    const left = token.startsWith(":");
    const right = token.endsWith(":");
    if (left && right) return "center";
    if (left) return "left";
    if (right) return "right";
    return null;
  });
}

function cellsOf(row: SyntaxNode, ctx: ParseCtx): Inline[][] {
  const cells: Inline[][] = [];
  for (let child = row.firstChild; child; child = child.nextSibling) {
    if (child.type.name === "TableCell") cells.push(parseInlines(child, ctx));
  }
  return cells;
}

function tableBlock(node: SyntaxNode, ctx: ParseCtx): Block {
  let header: Inline[][] = [];
  const rows: Inline[][][] = [];
  let align: Align[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    const name = child.type.name;
    if (name === "TableHeader") {
      if (intersects(child, ctx.clip)) header = cellsOf(child, ctx);
    } else if (name === "TableRow") {
      if (intersects(child, ctx.clip)) rows.push(cellsOf(child, ctx));
    } else if (name === "TableDelimiter") {
      align = parseAlign(ctx.state.sliceDoc(child.from, child.to));
    }
  }
  return { type: "table", align, header, rows };
}

/** 不依赖子节点结构的叶子块：段落、分割线、原始 HTML 与链接定义。 */
function leafBlock(name: string, node: SyntaxNode, ctx: ParseCtx): Block[] | null {
  if (name === "Paragraph" || name === "Task") {
    return [{ type: "para", children: parseInlines(node, ctx) }];
  }
  if (name === "HorizontalRule") return [{ type: "hr" }];
  if (name === "HTMLBlock") {
    const raw = clipped(ctx, node.from, node.to);
    return raw ? [{ type: "html", html: raw }] : [];
  }
  if (name === "LinkReference") {
    const raw = clipped(ctx, node.from, node.to);
    return raw ? [{ type: "para", children: [{ type: "text", text: raw }] }] : [];
  }
  return null;
}

function blocksOf(node: SyntaxNode, ctx: ParseCtx): Block[] {
  if (!intersects(node, ctx.clip)) return [];
  const name = node.type.name;
  const leaf = leafBlock(name, node, ctx);
  if (leaf) return leaf;
  if (/^(?:ATX|Setext)Heading[1-6]$/.test(name)) return [headingBlock(node, ctx)];
  if (name === "Blockquote") return [quoteBlock(node, ctx)];
  if (name === "BulletList") return [listBlock(node, ctx, false)];
  if (name === "OrderedList") return [listBlock(node, ctx, true)];
  if (name === "FencedCode" || name === "CodeBlock") return [codeBlock(node, ctx)];
  if (name === "Table") return [tableBlock(node, ctx)];
  if (node.firstChild) return parseBlocks(node, ctx);
  return [];
}

/** 把块级语法树节点（Document / Blockquote / ListItem 等）收成块模型。 */
export function parseBlocks(node: SyntaxNode, ctx: ParseCtx): Block[] {
  const out: Block[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    out.push(...blocksOf(child, ctx));
  }
  return out;
}

/** 文档顶层解析：把 `:::` 容器正文里的块收进 container 块。
 *  调用方传入的树来自"容器围栏行被替换成空格"的等长文档，偏移仍与原文档一致。 */
export function parseDocument(
  node: SyntaxNode,
  ctx: ParseCtx,
  containers: ContainerBlock[],
): Block[] {
  if (containers.length === 0) return parseBlocks(node, ctx);
  const out: Block[] = [];
  const emitted = new Set<ContainerBlock>();
  let active: { block: ContainerBlock; blocks: Block[] } | null = null;
  const flush = (): void => {
    if (!active) return;
    if (active.blocks.length > 0) {
      out.push({
        type: "container",
        kind: active.block.kind,
        title: active.block.title,
        blocks: active.blocks,
      });
    }
    emitted.add(active.block);
    active = null;
  };
  for (let child = node.firstChild; child; child = child.nextSibling) {
    const line = ctx.state.doc.lineAt(child.from).number;
    const holder = containers.find((block) => line > block.openLine && line < block.closeLine);
    if (holder) {
      if (!active || active.block !== holder) {
        flush();
        active = { block: holder, blocks: [] };
      }
      active.blocks.push(...blocksOf(child, ctx));
    } else {
      flush();
      out.push(...blocksOf(child, ctx));
    }
  }
  flush();
  for (const block of containers) {
    if (emitted.has(block)) continue;
    const open = ctx.state.doc.line(block.openLine);
    const close = ctx.state.doc.line(block.closeLine);
    if (open.from < ctx.clip.to && close.to > ctx.clip.from) {
      out.push({ type: "container", kind: block.kind, title: block.title, blocks: [] });
    }
  }
  return out;
}
