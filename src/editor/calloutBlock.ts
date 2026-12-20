import { Decoration } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import { calloutMarker, type CalloutKind } from "../doc/callouts";
import { CalloutHeaderWidget } from "./callout";
import { inside, type Sink } from "./marks";

const QUOTE_LINES = new Map<string, Decoration>();

/** 引用行的装饰：把嵌套层级写进 `--quote-depth`，CSS 据此缩进并画出内层竖线。
 *  同一 class 但不同深度不能共用 `lineOf` 的缓存。 */
function quoteLineOf(depth: number, cls: string): Decoration {
  const key = `${depth}\u0000${cls}`;
  let deco = QUOTE_LINES.get(key);
  if (!deco) {
    deco = Decoration.line({ class: cls, attributes: { style: `--quote-depth: ${depth}` } });
    QUOTE_LINES.set(key, deco);
  }
  return deco;
}

/** 一行开头的 `>` 个数：嵌套引用的层级直接由源码决定，比语法树稳。 */
function quoteDepth(text: string): number {
  const match = /^\s{0,3}(?:>\s?)+/.exec(text);
  return match ? (match[0].match(/>/g) ?? []).length : 0;
}

/** 引用块的行装饰：整段是一块纸，首尾行各收一个圆角。
 *  只处理最外层 Blockquote（内层的行已经在 quoted 里），深度按每行 `>` 数算。 */
function quoteLines(
  sink: Sink,
  first: number,
  last: number,
  kind: CalloutKind | null,
  quoted: Set<number>,
): void {
  let previous = 1;
  for (let number = first; number <= last; number++) {
    const line = sink.state.doc.line(number);
    quoted.add(number);
    if (!inside(line.from, sink.clip)) continue;
    const edge =
      number === first && number === last
        ? " cm-quote-first cm-quote-last"
        : number === first
          ? " cm-quote-first"
          : number === last
            ? " cm-quote-last"
            : "";
    const base = kind ? `cm-quote cm-callout cm-callout--${kind}` : "cm-quote";
    const depth = quoteDepth(line.text) || previous;
    previous = depth;
    sink.out.push(quoteLineOf(depth, `${base}${edge}`).range(line.from));
  }
}

/** 引用块首行是不是 GitHub 提示块。 */
export function calloutKindOf(state: EditorState, from: number): CalloutKind | null {
  const marker = calloutMarker(state.doc.lineAt(from).text);
  return marker ? marker.kind : null;
}

/** 提示块正文行：与引用共用竖线层级，但首尾间距由标题块自己控制。 */
function calloutLine(
  sink: Sink,
  number: number,
  kind: CalloutKind,
  last: number,
  quoted: Set<number>,
): void {
  const line = sink.state.doc.line(number);
  quoted.add(number);
  if (!inside(line.from, sink.clip)) return;
  const edge = number === last ? " is-callout-last" : "";
  const cls = `cm-quote cm-callout cm-callout--${kind}${edge}`;
  sink.out.push(quoteLineOf(quoteDepth(line.text) || 1, cls).range(line.from));
}

/** 标题行是块级 widget，只能由 StateField 提供（ViewPlugin 不能产出块装饰）。
 *  首行只有标记时整行换成标题块，避免留下空行；同行还有正文时把标题块插在
 *  行首，正文自然落到标题下方。 */
export function calloutHeaderDecoration(
  state: EditorState,
  from: number,
): Range<Decoration> | null {
  const head = state.doc.lineAt(from);
  const marker = calloutMarker(head.text);
  if (!marker) return null;
  const header = new CalloutHeaderWidget(marker.kind);
  const markerOnly = head.text.slice(marker.fullEnd).trim() === "";
  if (markerOnly) {
    return Decoration.replace({ block: true, widget: header, atomic: true }).range(
      head.from,
      head.to,
    );
  }
  return Decoration.widget({ widget: header, block: true, side: -1 }).range(head.from);
}

/** 提示块的行装饰与行内标记隐藏（这些可以由 ViewPlugin 提供）。 */
function calloutLines(
  sink: Sink,
  first: number,
  last: number,
  kind: CalloutKind,
  quoted: Set<number>,
): void {
  const head = sink.state.doc.line(first);
  const marker = calloutMarker(head.text);
  if (!marker) return;
  const markerOnly = head.text.slice(marker.fullEnd).trim() === "";
  if (markerOnly) {
    quoted.add(first);
    for (let number = first + 1; number <= last; number++) {
      calloutLine(sink, number, kind, last, quoted);
    }
    return;
  }
  const start = head.from + marker.start;
  const end = head.from + marker.fullEnd;
  if (inside(start, sink.clip) && inside(end, sink.clip)) {
    sink.out.push(Decoration.replace({}).range(start, end));
  }
  for (let number = first; number <= last; number++) {
    calloutLine(sink, number, kind, last, quoted);
  }
}

/** 引用块 / 提示块的整段装饰。直观模式下的提示块走 GitHub 标题行，
 *  其余情况沿用普通引用的竖线与水洗。 */
export function quoteBlockLines(
  sink: Sink,
  first: number,
  last: number,
  opts: { kind: CalloutKind | null; hideMarks: boolean; quoted: Set<number> },
): void {
  if (opts.kind && opts.hideMarks) calloutLines(sink, first, last, opts.kind, opts.quoted);
  else quoteLines(sink, first, last, opts.kind, opts.quoted);
}
