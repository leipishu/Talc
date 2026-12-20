import { Decoration } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import { calloutMarker } from "../doc/callouts";
import {
  CONTAINER_COLOR,
  containerOpen,
  scanContainers,
  type ContainerBlock,
} from "../doc/containers";

/** 源码模式里的两类提示块高亮：GitHub `> [!KIND]` 与 VitePress `::: kind`。
 *  只给标记文字上色，不加底色、边框或整行背景；颜色走主题令牌。 */

const TOKEN: Record<string, string> = {
  note: "var(--md-quote)",
  tip: "var(--diff-add)",
  important: "var(--md-em)",
  warning: "var(--modified)",
  caution: "var(--danger)",
  details: "var(--text-2)",
};

const MARK_DECOS = new Map<string, Decoration>();

function markDeco(token: string): Decoration {
  let deco = MARK_DECOS.get(token);
  if (!deco) {
    deco = Decoration.mark({
      class: "cm-src-callout",
      attributes: { style: `--callout-tone:${token}` },
    });
    MARK_DECOS.set(token, deco);
  }
  return deco;
}

function isQuoteLine(text: string): boolean {
  return /^\s{0,3}>/.test(text);
}

function pushGithubCallouts(
  state: EditorState,
  firstLine: number,
  lastLine: number,
  out: Range<Decoration>[],
): void {
  const doc = state.doc;
  let line = firstLine;
  while (line <= lastLine) {
    if (!isQuoteLine(doc.line(line).text)) {
      line += 1;
      continue;
    }
    let top = line;
    while (top > 1 && isQuoteLine(doc.line(top - 1).text)) top -= 1;
    let end = line;
    while (end < doc.lines && isQuoteLine(doc.line(end + 1).text)) end += 1;
    const marker = calloutMarker(doc.line(top).text);
    if (marker) {
      const token = TOKEN[marker.kind] ?? TOKEN.note;
      const head = doc.line(top);
      out.push(markDeco(token).range(head.from + marker.start, head.from + marker.end));
    }
    line = end + 1;
  }
}

const CONTAINER_CACHE = new WeakMap<object, ContainerBlock[]>();

function containersOf(state: EditorState): ContainerBlock[] {
  const key = state.doc as unknown as object;
  let blocks = CONTAINER_CACHE.get(key);
  if (!blocks) {
    blocks = scanContainers(state);
    CONTAINER_CACHE.set(key, blocks);
  }
  return blocks;
}

function pushContainers(
  state: EditorState,
  firstLine: number,
  lastLine: number,
  out: Range<Decoration>[],
): void {
  for (const block of containersOf(state)) {
    if (block.closeLine < firstLine || block.openLine > lastLine) continue;
    const token = TOKEN[CONTAINER_COLOR[block.kind]] ?? TOKEN.note;
    const open = state.doc.line(block.openLine);
    const marker = containerOpen(open.text);
    if (marker) {
      const start = open.from + open.text.indexOf(":::");
      out.push(markDeco(token).range(start, open.to));
    }
    const close = state.doc.line(block.closeLine);
    const closeStart = close.text.indexOf(":::");
    if (closeStart >= 0) {
      out.push(markDeco(token).range(close.from + closeStart, close.to));
    }
  }
}

export interface SourceCalloutFlags {
  callout: boolean;
  container: boolean;
}

/** 源码模式视口内的提示块高亮。 */
export function pushCalloutHighlight(
  state: EditorState,
  viewport: { from: number; to: number },
  out: Range<Decoration>[],
  flags: SourceCalloutFlags,
): void {
  const firstLine = state.doc.lineAt(viewport.from).number;
  const lastLine = state.doc.lineAt(viewport.to).number;
  if (flags.callout) pushGithubCallouts(state, firstLine, lastLine, out);
  if (flags.container) pushContainers(state, firstLine, lastLine, out);
}
