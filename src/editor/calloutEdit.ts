import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { calloutMarker, type CalloutKind } from "../doc/callouts";
import { containerOpen, scanContainers, type ContainerKind } from "../doc/containers";
import { refreshBlocks } from "./blockEffects";

/** 文档里一个提示块的定位信息。 */
export interface CalloutSpan {
  kind: CalloutKind;
  lineFrom: number;
  markerFrom: number;
  markerTo: number;
}

function isQuoteLine(text: string): boolean {
  return /^\s{0,3}>/.test(text);
}

/** 找到 `pos` 所在的提示块：从当前行向上找到连续引用块的首行，再读 `[!KIND]`。 */
export function calloutAt(state: EditorState, pos: number): CalloutSpan | null {
  const clamped = Math.max(0, Math.min(pos, state.doc.length));
  const number = state.doc.lineAt(clamped).number;
  if (!isQuoteLine(state.doc.line(number).text)) return null;
  let first = number;
  while (first > 1 && isQuoteLine(state.doc.line(first - 1).text)) first -= 1;
  const line = state.doc.line(first);
  const marker = calloutMarker(line.text);
  if (!marker) return null;
  return {
    kind: marker.kind,
    lineFrom: line.from,
    markerFrom: line.from + marker.start,
    markerTo: line.from + marker.end,
  };
}

/** 修改已有提示块的类型：只替换首行的 `[!KIND]` 标记。 */
export function setCalloutKind(view: EditorView, kind: CalloutKind, pos?: number | null): boolean {
  const at = calloutAt(view.state, pos ?? view.state.selection.main.head);
  if (!at || at.kind === kind) return false;
  view.dispatch({
    changes: {
      from: at.markerFrom,
      to: at.markerTo,
      insert: `[!${kind.toUpperCase()}]`,
    },
    effects: refreshBlocks.of(null),
    userEvent: "input",
  });
  view.focus();
  return true;
}

function quoteSelected(selected: string): string {
  return selected
    .replace(/\n+$/, "")
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function calloutBlock(kind: CalloutKind, selected: string): string {
  const header = `> [!${kind.toUpperCase()}]`;
  return selected ? `${header}\n${quoteSelected(selected)}` : `${header}\n> `;
}

/** 在光标处插入提示块：选中文本时把它包进提示块，否则给出空内容行并把光标放进去。 */
export function insertCallout(view: EditorView | null, kind: CalloutKind): void {
  if (!view) return;
  const { state } = view;
  const { from, to } = state.selection.main;
  const selected = state.sliceDoc(from, to);
  const block = calloutBlock(kind, selected);
  const before = from > 0 ? state.sliceDoc(from - 1, from) : "\n";
  const after = to < state.doc.length ? state.sliceDoc(to, to + 1) : "\n";
  const lead = before === "\n" ? "" : "\n";
  let tail = "";
  if (to < state.doc.length) {
    if (selected) tail = after === "\n" ? "\n" : "\n\n";
    else if (after !== "\n") tail = "\n";
  }
  const insert = `${lead}${block}${tail}`;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + lead.length + block.length },
    userEvent: "input",
  });
  view.focus();
}

/** 文档里一个 `:::` 容器的定位信息。 */
export interface ContainerSpan {
  kind: ContainerKind;
  openLine: number;
  closeLine: number;
  /** 起始行行首的文档偏移（可直接作为 pos 传回 containerAt） */
  openFrom: number;
  typeFrom: number;
  typeTo: number;
}

export function containerAt(state: EditorState, pos: number): ContainerSpan | null {
  const clamped = Math.max(0, Math.min(pos, state.doc.length));
  const lineNumber = state.doc.lineAt(clamped).number;
  const block = scanContainers(state).find(
    (item) => lineNumber >= item.openLine && lineNumber <= item.closeLine,
  );
  if (!block) return null;
  const open = state.doc.line(block.openLine);
  const marker = containerOpen(open.text);
  if (!marker) return null;
  return {
    kind: block.kind,
    openLine: block.openLine,
    closeLine: block.closeLine,
    openFrom: open.from,
    typeFrom: open.from + marker.typeFrom,
    typeTo: open.from + marker.typeTo,
  };
}

/** 修改 `:::` 容器的类型：只替换起始行的类型名，自定义标题与正文保持不动。 */
export function setContainerKind(
  view: EditorView,
  kind: ContainerKind,
  pos?: number | null,
): boolean {
  const at = containerAt(view.state, pos ?? view.state.selection.main.head);
  if (!at || at.kind === kind) return false;
  view.dispatch({
    changes: { from: at.typeFrom, to: at.typeTo, insert: kind },
    effects: refreshBlocks.of(null),
    userEvent: "input",
  });
  view.focus();
  return true;
}

/** 在光标处插入 VitePress 容器：选中文本时包进容器，否则把光标放到正文行。 */
export function insertContainer(view: EditorView | null, kind: ContainerKind): void {
  if (!view) return;
  const { state } = view;
  const { from, to } = state.selection.main;
  const selected = state.sliceDoc(from, to);
  const header = `::: ${kind}`;
  const body = selected.replace(/\n+$/, "");
  const block = selected ? `${header}\n${body}\n:::` : `${header}\n\n:::`;
  const before = from > 0 ? state.sliceDoc(from - 1, from) : "\n";
  const after = to < state.doc.length ? state.sliceDoc(to, to + 1) : "\n";
  const lead = before === "\n" ? "" : "\n";
  let tail = "";
  if (to < state.doc.length) tail = after === "\n" ? "\n" : "\n\n";
  const insert = `${lead}${block}${tail}`;
  const cursor = selected
    ? from + lead.length + header.length + 1 + body.length
    : from + lead.length + header.length + 1;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: cursor },
    userEvent: "input",
  });
  view.focus();
}
