import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState, Line } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { frontMatterRange } from "../frontMatterField";
import { rescueMarks } from "./rescue";

/** 行内格式的种类。`autolink` 只用于收起 `<url>` 的尖括号，不参与回车拆分。 */
export type MarkKind = "strong" | "em" | "strike" | "code" | "link" | "autolink";

/** 一处行内格式在源码里的完整位置：内容区间与两侧标记区间。 */
export interface MarkSpan {
  kind: MarkKind;
  nodeFrom: number;
  nodeTo: number;
  contentFrom: number;
  contentTo: number;
  openFrom: number;
  openTo: number;
  closeFrom: number;
  closeTo: number;
  openText: string;
  closeText: string;
  /** 语法树没认出来、由中文标点规则救援出来的区间 */
  rescued?: boolean;
}

/** 光标不该停留的语法标记。`side` 指明内容在标记的哪一侧：
 *  `open` 向右侧内容吸附，`close` 向左侧内容吸附。 */
export interface HiddenRange {
  from: number;
  to: number;
  side: "open" | "close";
}

/** 一个可见字符（按码点算）及其携带的格式。 */
export interface Unit {
  from: number;
  to: number;
  marks: MarkSpan[];
}

/** 一行的语义模型：可见字符、行内格式与隐藏标记。 */
export interface LineModel {
  line: Line;
  marks: MarkSpan[];
  hidden: HiddenRange[];
  units: Unit[];
  /** 块级前缀（标题 `## `、列表 `- `、引用 `> `）结束的位置。 */
  prefixEnd: number;
}

const MARK_KIND: Record<string, MarkKind> = {
  StrongEmphasis: "strong",
  Emphasis: "em",
  Strikethrough: "strike",
  InlineCode: "code",
  Link: "link",
  Autolink: "autolink",
};

const PREFIX_MARK = new Set(["HeaderMark", "QuoteMark", "ListMark", "TaskMarker"]);
const RAW_LINE = new Set(["FencedCode", "CodeBlock", "HTMLBlock", "Table", "TableRow"]);

function isWikiLink(state: EditorState, from: number, to: number): boolean {
  const before = from > 0 ? state.sliceDoc(from - 1, from) : "";
  const after = to < state.doc.length ? state.sliceDoc(to, to + 1) : "";
  return before === "[" && after === "]";
}

function skipMarkNode(state: EditorState, name: string, from: number, to: number): boolean {
  if (name !== "Link") return false;
  const text = state.sliceDoc(from, to);
  if (text.startsWith("[^")) return true;
  return isWikiLink(state, from, to);
}

function markSpanOf(state: EditorState, kind: MarkKind, node: SyntaxNode): MarkSpan | null {
  if (kind === "link") {
    const children = node.getChildren("LinkMark");
    const open = children[0];
    const labelClose = children.find((child) => state.sliceDoc(child.from, child.to) === "]");
    if (!open || !labelClose) return null;
    return span(state, {
      kind,
      nodeFrom: node.from,
      nodeTo: node.to,
      contentFrom: open.to,
      contentTo: labelClose.from,
    });
  }
  const first = node.firstChild;
  const last = node.lastChild;
  if (!first || !last || first.from === last.from) return null;
  return span(state, {
    kind,
    nodeFrom: node.from,
    nodeTo: node.to,
    contentFrom: first.to,
    contentTo: last.from,
  });
}

interface SpanBounds {
  kind: MarkKind;
  nodeFrom: number;
  nodeTo: number;
  contentFrom: number;
  contentTo: number;
}

function span(state: EditorState, bounds: SpanBounds): MarkSpan | null {
  const { kind, nodeFrom, nodeTo, contentFrom, contentTo } = bounds;
  if (contentTo <= contentFrom) return null;
  return {
    kind,
    nodeFrom,
    nodeTo,
    contentFrom,
    contentTo,
    openFrom: nodeFrom,
    openTo: contentFrom,
    closeFrom: contentTo,
    closeTo: nodeTo,
    openText: state.sliceDoc(nodeFrom, contentFrom),
    closeText: state.sliceDoc(contentTo, nodeTo),
  };
}

function prefixRange(
  state: EditorState,
  node: SyntaxNode,
  name: string,
  to: number,
): [number, number] {
  if (name === "HeaderMark" && !node.parent?.name.startsWith("ATXHeading")) return [0, 0];
  const next = state.sliceDoc(to, to + 1);
  return [node.from, next === " " ? to + 1 : to];
}

function collectLine(state: EditorState, line: Line): LineModel {
  const marks: MarkSpan[] = [];
  const hidden: HiddenRange[] = [];
  const prefixes: [number, number][] = [];
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state);

  tree.iterate({
    from: line.from,
    to: line.to,
    enter: (ref) => {
      const name = ref.name;
      if (name === "Image") {
        if (ref.from >= line.from && ref.to <= line.to) {
          hidden.push({ from: ref.from, to: ref.to, side: "close" });
        }
        return false;
      }
      if (PREFIX_MARK.has(name)) {
        const range = prefixRange(state, ref.node, name, ref.to);
        if (range[1] > range[0] && range[0] >= line.from && range[1] <= line.to)
          prefixes.push(range);
        return;
      }
      const kind = MARK_KIND[name];
      if (!kind) return;
      if (ref.from < line.from || ref.to > line.to) return;
      if (skipMarkNode(state, name, ref.from, ref.to)) return;
      const mark = markSpanOf(state, kind, ref.node);
      if (!mark) return;
      marks.push(mark);
      hidden.push({ from: mark.openFrom, to: mark.openTo, side: "open" });
      hidden.push({ from: mark.closeFrom, to: mark.closeTo, side: "close" });
    },
  });

  let prefixEnd = line.from;
  for (const [, to] of prefixes) prefixEnd = Math.max(prefixEnd, to);
  if (prefixEnd > line.from) hidden.push({ from: line.from, to: prefixEnd, side: "open" });

  hidden.sort((a, b) => a.from - b.from || a.to - b.to);
  if (!rawLine(state, line, tree)) {
    for (const mark of rescueMarks(state, line, marks, hidden)) {
      marks.push(mark);
      hidden.push({ from: mark.openFrom, to: mark.openTo, side: "open" });
      hidden.push({ from: mark.closeFrom, to: mark.closeTo, side: "close" });
    }
    hidden.sort((a, b) => a.from - b.from || a.to - b.to);
  }
  marks.sort((a, b) => a.nodeFrom - b.nodeFrom || b.nodeTo - a.nodeTo);
  const units = collectUnits(state, line, marks, hidden);
  return { line, marks, hidden, units, prefixEnd };
}

/** 代码块 / 表格 / HTML 块 / front-matter 里的 `*` 是内容，不做强调救援。 */
function rawLine(state: EditorState, line: Line, tree: ReturnType<typeof syntaxTree>): boolean {
  const front = frontMatterRange(state);
  if (front && line.from >= front.from && line.to <= front.to) return true;
  let node: SyntaxNode | null = tree.resolveInner(line.from, 1);
  while (node) {
    if (RAW_LINE.has(node.name)) return true;
    node = node.parent;
  }
  return false;
}

function hiddenAt(hidden: HiddenRange[], pos: number): HiddenRange | null {
  let lo = 0;
  let hi = hidden.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const range = hidden[mid];
    if (pos < range.from) hi = mid - 1;
    else if (pos >= range.to) lo = mid + 1;
    else return range;
  }
  return null;
}

function collectUnits(
  state: EditorState,
  line: Line,
  marks: MarkSpan[],
  hidden: HiddenRange[],
): Unit[] {
  const units: Unit[] = [];
  let pos = line.from;
  while (pos < line.to) {
    const skipped = hiddenAt(hidden, pos);
    if (skipped) {
      pos = Math.max(skipped.to, pos + 1);
      continue;
    }
    const rest = state.sliceDoc(pos, Math.min(pos + 2, line.to));
    const code = rest.codePointAt(0) ?? 0;
    const len = code > 0xffff ? 2 : 1;
    const to = Math.min(pos + len, line.to);
    const carried = marks.filter((mark) => mark.contentFrom <= pos && to <= mark.contentTo);
    units.push({ from: pos, to, marks: carried });
    pos = to;
  }
  return units;
}

const CACHE = new WeakMap<EditorState, Map<number, LineModel>>();

/** 取某一行的语义模型。同一份 EditorState 里按行号缓存，一次按键里的多次查询不会重复解析。 */
export function lineModel(state: EditorState, lineOrNumber: Line | number): LineModel {
  const line = typeof lineOrNumber === "number" ? state.doc.line(lineOrNumber) : lineOrNumber;
  let byLine = CACHE.get(state);
  if (!byLine) {
    byLine = new Map();
    CACHE.set(state, byLine);
  }
  const cached = byLine.get(line.number);
  if (cached && cached.line.from === line.from && cached.line.to === line.to) return cached;
  const model = collectLine(state, line);
  byLine.set(line.number, model);
  return model;
}
