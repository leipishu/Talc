import type { SyntaxNode } from "@lezer/common";
import type { EditorState } from "@codemirror/state";
import type { CalloutKind } from "../../doc/callouts";
import type { ContainerKind } from "../../doc/containers";

/** 复制转换用的轻量文档模型：与 Lezer 语法树解耦，纯文本与 HTML 两个
 *  渲染器共用同一份结果，避免两边各自遍历语法树而慢慢漂移。 */

export type { CalloutKind } from "../../doc/callouts";
export type { ContainerKind } from "../../doc/containers";

export type Align = "left" | "center" | "right" | null;

export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "del"; children: Inline[] }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "image"; src: string; alt: string }
  | { type: "html"; html: string }
  | { type: "break" };

export type Block =
  | { type: "para"; children: Inline[] }
  | { type: "heading"; level: number; children: Inline[] }
  | { type: "code"; lang: string; text: string }
  | { type: "quote"; callout: CalloutKind | null; blocks: Block[] }
  | { type: "container"; kind: ContainerKind; title: string | null; blocks: Block[] }
  | { type: "list"; ordered: boolean; start: number; items: Block[][] }
  | { type: "table"; align: Align[]; header: Inline[][]; rows: Inline[][][] }
  | { type: "hr" }
  | { type: "html"; html: string };

export interface Clip {
  from: number;
  to: number;
}

export interface ParseCtx {
  state: EditorState;
  clip: Clip;
}

/** 节点与选区是否有交集。边界相接不算（选区结束在节点起点）。 */
export function intersects(node: SyntaxNode, clip: Clip): boolean {
  return node.to > clip.from && node.from < clip.to;
}

/** 节点在选区内的那一段原文。 */
export function clipped(ctx: ParseCtx, from: number, to: number): string {
  const start = Math.max(from, ctx.clip.from);
  const end = Math.min(to, ctx.clip.to);
  return start < end ? ctx.state.sliceDoc(start, end) : "";
}

/** 相邻文本合并成一个节点：渲染时少一层拼接，也方便调用方按前缀裁剪。 */
export function pushText(out: Inline[], text: string): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === "text") last.text += text;
  else out.push({ type: "text", text });
}

/** 把一段行内节点并入目标数组（用于没有地址的引用式链接）。 */
export function appendInlines(out: Inline[], items: Inline[]): void {
  for (const item of items) {
    if (item.type === "text") pushText(out, item.text);
    else out.push(item);
  }
}

/** 行内文本的换行按渲染口径折成空格：Markdown 软换行在 HTML 里就是空白。 */
export function normalizeText(text: string): string {
  return text.replace(/[ \t]*\r?\n[ \t]*/g, " ");
}

/** 当前选区下的节点原文（用于语法树之外的语义判断，如 `[[双链]]` 的括号）。 */
export function rawAt(ctx: ParseCtx, from: number, to: number): string {
  return ctx.state.sliceDoc(from, to);
}
