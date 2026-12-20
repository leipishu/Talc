import type { EditorState } from "@codemirror/state";

/** VitePress / VuePress 风格的 `::: tip` 容器提示块。 */

export type ContainerKind = "tip" | "info" | "warning" | "danger" | "details";

export type ContainerLabels = Record<ContainerKind, string>;

export const CONTAINER_KINDS: ContainerKind[] = ["tip", "info", "warning", "danger", "details"];

/** 常见框架别名 → 规范类型。 */
const ALIASES: Record<string, ContainerKind> = {
  tip: "tip",
  hint: "tip",
  info: "info",
  note: "info",
  important: "info",
  warning: "warning",
  warn: "warning",
  danger: "danger",
  error: "danger",
  caution: "danger",
  details: "details",
};

/** 规范类型 → 复用 GitHub 提示块的配色令牌（`.callout--*` / `.cm-callout--*`）。 */
export const CONTAINER_COLOR: Record<ContainerKind, string> = {
  tip: "tip",
  info: "note",
  warning: "warning",
  danger: "caution",
  details: "details",
};

export const DEFAULT_CONTAINER_LABELS: ContainerLabels = {
  tip: "提示",
  info: "信息",
  warning: "警告",
  danger: "危险",
  details: "详情",
};

/** 容器视觉：圆角浅底色 + 描边，与 GitHub 提示块的左侧色条区分开。
 *  用内联样式而不是新增 CSS 规则，颜色仍走主题令牌，样式棘轮不会被撑大。 */
const CONTAINER_BG = "color-mix(in srgb, var(--callout) 10%, transparent)";
const CONTAINER_BORDER = "color-mix(in srgb, var(--callout) 45%, transparent)";
const DETAILS_TONE = "--callout:var(--text-2)";

function tone(kind: ContainerKind): string {
  return kind === "details" ? DETAILS_TONE : "";
}

function join(parts: string[]): string {
  return parts.filter(Boolean).join(";");
}

export function containerPreviewStyle(kind: ContainerKind): string {
  return join([
    "margin:16px 0",
    "padding:12px 16px",
    `border:1px solid ${CONTAINER_BORDER}`,
    "border-radius:8px",
    `background:${CONTAINER_BG}`,
    "color:var(--text-1)",
    tone(kind),
  ]);
}

export function containerHeaderStyle(kind: ContainerKind, solo: boolean): string {
  return join([
    `background:${CONTAINER_BG}`,
    `border:1px solid ${CONTAINER_BORDER}`,
    solo ? "" : "border-bottom:none",
    `border-radius:${solo ? "8px" : "8px 8px 0 0"}`,
    "padding-inline:14px",
    tone(kind),
  ]);
}

export function containerLineStyle(kind: ContainerKind, last: boolean): string {
  return join([
    `background:${CONTAINER_BG}`,
    `border-left:1px solid ${CONTAINER_BORDER}`,
    `border-right:1px solid ${CONTAINER_BORDER}`,
    "padding-inline:14px",
    last ? `border-bottom:1px solid ${CONTAINER_BORDER}` : "",
    last ? "border-radius:0 0 8px 8px" : "",
    last ? "padding-bottom:8px" : "",
    tone(kind),
  ]);
}

export interface ContainerMarker {
  kind: ContainerKind;
  /** 自定义标题；未写时为 null */
  title: string | null;
  /** 类型名在行内的起止偏移，改类型时只替换这一段 */
  typeFrom: number;
  typeTo: number;
}

export function isContainerKind(value: string): value is ContainerKind {
  return value in CONTAINER_COLOR;
}

/** 识别 `::: tip [标题]` 开头的行；不是已知容器类型返回 null。 */
export function containerOpen(line: string): ContainerMarker | null {
  const match = /^\s{0,3}:::\s*([A-Za-z][\w-]*)(?:\s+(.+?))?\s*$/.exec(line);
  if (!match) return null;
  const kind = ALIASES[match[1].toLowerCase()];
  if (!kind) return null;
  const typeFrom = match[0].indexOf(match[1]);
  return {
    kind,
    title: match[2]?.trim() || null,
    typeFrom,
    typeTo: typeFrom + match[1].length,
  };
}

export function isContainerClose(line: string): boolean {
  return /^\s{0,3}:::\s*$/.test(line);
}

export interface ContainerBlock {
  kind: ContainerKind;
  title: string | null;
  /** 1 起始的行号 */
  openLine: number;
  closeLine: number;
}

interface FenceState {
  char: string;
  length: number;
}

function fenceOpen(line: string): FenceState | null {
  const match = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
  if (!match) return null;
  return { char: match[1][0], length: match[1].length };
}

function fenceClose(line: string, fence: FenceState): boolean {
  const escaped = fence.char === "`" ? "`" : "~";
  return new RegExp(`^\\s{0,3}${escaped}{${fence.length},}\\s*$`).test(line);
}

/** 扫描整篇文档里的 `:::` 容器块（忽略围栏代码块里的同名行；未闭合不认）。 */
export function scanContainers(state: EditorState): ContainerBlock[] {
  const blocks: ContainerBlock[] = [];
  let number = 1;
  let fence: FenceState | null = null;
  while (number <= state.doc.lines) {
    const text = state.doc.line(number).text;
    if (fence) {
      if (fenceClose(text, fence)) fence = null;
      number += 1;
      continue;
    }
    const opened = fenceOpen(text);
    if (opened) {
      fence = opened;
      number += 1;
      continue;
    }
    const marker = containerOpen(text);
    if (!marker) {
      number += 1;
      continue;
    }
    const close = findClose(state, number + 1);
    if (close === 0) {
      number += 1;
      continue;
    }
    blocks.push({
      kind: marker.kind,
      title: marker.title,
      openLine: number,
      closeLine: close,
    });
    number = close + 1;
  }
  return blocks;
}

function findClose(state: EditorState, from: number): number {
  let fence: FenceState | null = null;
  for (let number = from; number <= state.doc.lines; number++) {
    const text = state.doc.line(number).text;
    if (fence) {
      if (fenceClose(text, fence)) fence = null;
      continue;
    }
    const opened = fenceOpen(text);
    if (opened) {
      fence = opened;
      continue;
    }
    if (isContainerClose(text)) return number;
  }
  return 0;
}
