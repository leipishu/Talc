/** 行内格式的序列化：把"每个可见字符带哪些格式"重新写成干净的 Markdown。
 *
 *  支持粗体 / 斜体 / 删除线任意重叠；行内代码独占，不与强调互相嵌套；
 *  链接与图片等结构保持原样。先尝试栈式嵌套输出，重叠区间导致相邻标记有歧义时
 *  再走逐段独立包裹的候选搜索（见 `inlineValidate.ts`）。 */

import type { EditorState, Line } from "@codemirror/state";
import { lineModel, type Unit } from "../semantic/inline";
import type { MarkId } from "./inlineMark";

export interface Wrapper {
  prefix: string;
  suffix: string;
  outer: string;
}

export interface Segment {
  units: number[];
  text: string;
  marks: MarkId[];
  wrappers: Wrapper[];
}

export interface LinkItem {
  from: number;
  to: number;
  contentFrom: number;
  contentTo: number;
  open: string;
  close: string;
}

export type Node =
  | { kind: "fixed"; text: string; from?: number; to?: number }
  | { kind: "segment"; index: number }
  | { kind: "link"; open: string; close: string; children: Node[] };

export interface Built {
  state: EditorState;
  nodes: Node[];
  segments: Segment[];
  links: LinkItem[];
  units: Unit[];
}

export interface Rendered {
  text: string;
  unitOut: { from: number; to: number }[];
  markers: { from: number; to: number }[];
}

const TOKENS: Record<"bold" | "italic" | "strike", string[]> = {
  bold: ["**", "__"],
  italic: ["*", "_"],
  strike: ["~~"],
};

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  items.forEach((item, index) => {
    const rest = [...items.slice(0, index), ...items.slice(index + 1)];
    for (const tail of permutations(rest)) out.push([item, ...tail]);
  });
  return out;
}

function cartesian(choices: string[][]): string[][] {
  return choices.reduce<string[][]>(
    (acc, options) => acc.flatMap((row) => options.map((option) => [...row, option])),
    [[]],
  );
}

function rank(outer: string): number {
  if (outer === "*") return 0;
  if (outer === "_") return 1;
  if (outer === "~") return 2;
  return 3;
}

function codeWrapper(text: string): Wrapper {
  const runs = text.match(/`+/g) ?? [];
  const fence = "`".repeat(Math.max(1, ...runs.map((run) => run.length + 1)));
  const pad = /^`|`$|^\s|\s$/.test(text) ? " " : "";
  return { prefix: fence + pad, suffix: pad + fence, outer: "`" };
}

const VARIANT_CACHE = new Map<string, Wrapper[]>();

function wrappersFor(key: string, marks: MarkId[], text: string): Wrapper[] {
  if (key === "code") return [codeWrapper(text)];
  if (marks.length === 0) return [{ prefix: "", suffix: "", outer: "" }];
  const cached = VARIANT_CACHE.get(key);
  if (cached) return cached;
  const ids = marks.filter((mark): mark is "bold" | "italic" | "strike" => mark !== "code");
  const found = new Map<string, Wrapper>();
  for (const order of permutations(ids)) {
    for (const tokens of cartesian(order.map((id) => TOKENS[id]))) {
      const prefix = tokens.join("");
      const suffix = tokens.slice().reverse().join("");
      found.set(`${prefix}\u0000${suffix}`, { prefix, suffix, outer: prefix.charAt(0) });
    }
  }
  const list = [...found.values()].sort(
    (a, b) => rank(a.outer) - rank(b.outer) || a.prefix.length - b.prefix.length,
  );
  VARIANT_CACHE.set(key, list);
  return list;
}

function collectAtoms(
  model: ReturnType<typeof lineModel>,
  line: Line,
): {
  atoms: { from: number; to: number }[];
  links: LinkItem[];
} {
  const links: LinkItem[] = model.marks
    .filter((mark) => mark.kind === "link")
    .map((mark) => ({
      from: mark.nodeFrom,
      to: mark.nodeTo,
      contentFrom: mark.contentFrom,
      contentTo: mark.contentTo,
      open: mark.openText,
      close: mark.closeText,
    }));
  const markerKeys = new Set<string>();
  for (const mark of model.marks) {
    markerKeys.add(`${mark.openFrom}:${mark.openTo}`);
    markerKeys.add(`${mark.closeFrom}:${mark.closeTo}`);
  }
  const atoms: { from: number; to: number }[] = model.marks
    .filter((mark) => mark.kind === "autolink")
    .map((mark) => ({ from: mark.nodeFrom, to: mark.nodeTo }));
  for (const range of model.hidden) {
    if (range.from === line.from && range.to === model.prefixEnd) continue;
    if (markerKeys.has(`${range.from}:${range.to}`)) continue;
    if (range.to > range.from) atoms.push({ from: range.from, to: range.to });
  }
  return { atoms, links };
}

interface BuildCtx {
  state: EditorState;
  units: Unit[];
  marks: MarkId[][];
  segments: Segment[];
  links: LinkItem[];
  atoms: { from: number; to: number }[];
}

function pushText(ctx: BuildCtx, nodes: Node[], start: number, end: number): void {
  if (end <= start) return;
  const { state, units, marks, segments } = ctx;
  let current: { units: number[]; marks: MarkId[]; key: string } | null = null;
  const flush = () => {
    if (!current) return;
    const text = current.units
      .map((index) => {
        const unit = units[index];
        return unit ? state.sliceDoc(unit.from, unit.to) : "";
      })
      .join("");
    nodes.push({ kind: "segment", index: segments.length });
    segments.push({ ...current, text, wrappers: wrappersFor(current.key, current.marks, text) });
    current = null;
  };
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!unit || unit.from < start || unit.to > end) continue;
    const set = marks[index] ?? [];
    const key = [...set].sort().join(",");
    if (current && current.key === key) current.units.push(index);
    else {
      flush();
      current = { units: [index], marks: [...set].sort(), key };
    }
  }
  flush();
}

function buildRange(ctx: BuildCtx, start: number, end: number, allowLinks: boolean): Node[] {
  const { state, links, atoms } = ctx;
  const localLinks = allowLinks
    ? links.filter((link) => link.from >= start && link.to <= end).sort((a, b) => a.from - b.from)
    : [];
  const localAtoms = atoms
    .filter(
      (atom) =>
        atom.from >= start &&
        atom.to <= end &&
        !localLinks.some((link) => atom.from >= link.from && atom.to <= link.to),
    )
    .sort((a, b) => a.from - b.from);
  const items = [
    ...localLinks.map((link) => ({ kind: "link" as const, from: link.from, to: link.to, link })),
    ...localAtoms.map((atom) => ({ kind: "atom" as const, from: atom.from, to: atom.to })),
  ].sort((a, b) => a.from - b.from);
  const nodes: Node[] = [];
  let cursor = start;
  for (const item of items) {
    pushText(ctx, nodes, cursor, item.from);
    if (item.kind === "atom") {
      nodes.push({
        kind: "fixed",
        text: state.sliceDoc(item.from, item.to),
        from: item.from,
        to: item.to,
      });
    } else {
      nodes.push({
        kind: "link",
        open: item.link.open,
        close: item.link.close,
        children: buildRange(ctx, item.link.contentFrom, item.link.contentTo, false),
      });
    }
    cursor = item.to;
  }
  pushText(ctx, nodes, cursor, end);
  return nodes;
}

export function buildBuilt(state: EditorState, line: Line, marks: MarkId[][]): Built {
  const model = lineModel(state, line);
  const { atoms, links } = collectAtoms(model, line);
  const ctx: BuildCtx = { state, units: model.units, marks, segments: [], links, atoms };
  const prefix = state.sliceDoc(line.from, model.prefixEnd);
  const nodes: Node[] = prefix
    ? [{ kind: "fixed", text: prefix, from: line.from, to: model.prefixEnd }]
    : [];
  nodes.push(...buildRange(ctx, model.prefixEnd, line.to, true));
  return { state, nodes, segments: ctx.segments, links, units: model.units };
}
