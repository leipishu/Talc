/** 序列化结果的验证与候选搜索。
 *
 *  栈式嵌套输出对大多数情况已经正确；遇到粗体 / 斜体区间相互重叠时，
 *  逐段独立包裹并搜索标记变体（`**`/`__`、`*`/`_`、`~~`），最后用真实
 *  解析器验证：每个可见字符解析出的格式与目标一致、没有标记泄漏成普通文字、
 *  链接结构未损坏。 */

import { markdownLanguage } from "@codemirror/lang-markdown";
import type { EditorState, Line } from "@codemirror/state";
import type { Tree } from "@lezer/common";
import { relaxedEmphasis } from "../../doc/markdownEmphasis";
import { buildBuilt, type Built, type Rendered } from "./inlineSerialize";
import { greedyChoices, renderChosen, renderStack, stackOrders } from "./inlineRender";
import type { MarkId } from "./inlineMark";

type Parser = { configure(extensions: unknown[]): Parser; parse(input: string): Tree };
const PARSER = (markdownLanguage.parser as unknown as Parser).configure([relaxedEmphasis]);
const NODE_MARK: Record<string, MarkId> = {
  StrongEmphasis: "bold",
  Emphasis: "italic",
  Strikethrough: "strike",
  InlineCode: "code",
};

interface Parsed {
  marks: { from: number; to: number; kind: MarkId }[];
  links: { from: number; to: number }[];
}

function parsed(text: string): Parsed {
  const marks: Parsed["marks"] = [];
  const links: Parsed["links"] = [];
  PARSER.parse(text).iterate({
    enter(node) {
      const kind = NODE_MARK[node.name];
      if (kind) marks.push({ from: node.from, to: node.to, kind });
      if (node.name !== "Link") return;
      const source = text.slice(node.from, node.to);
      if (source.startsWith("[^")) return;
      const before = node.from > 0 ? text.slice(node.from - 1, node.from) : "";
      const after = node.to < text.length ? text.slice(node.to, node.to + 1) : "";
      if (before === "[" && after === "]") return;
      links.push({ from: node.from, to: node.to });
    },
  });
  return { marks, links };
}

function sameMarks(got: Set<MarkId>, want: MarkId[]): boolean {
  return got.size === want.length && want.every((mark) => got.has(mark));
}

function unitsMatch(built: Built, desired: MarkId[][], rendered: Rendered, tree: Parsed): boolean {
  for (let index = 0; index < built.units.length; index += 1) {
    const place = rendered.unitOut[index];
    if (!place) return false;
    const got = new Set<MarkId>();
    for (const span of tree.marks) {
      if (place.from >= span.from && place.to <= span.to) got.add(span.kind);
    }
    if (!sameMarks(got, desired[index] ?? [])) return false;
  }
  return true;
}

function markersCovered(rendered: Rendered, tree: Parsed): boolean {
  return rendered.markers.every(
    (marker) =>
      marker.to <= marker.from ||
      tree.marks.some((span) => span.from <= marker.from && marker.to <= span.to),
  );
}

function linksIntact(built: Built, rendered: Rendered, tree: Parsed): boolean {
  if (tree.links.length !== built.links.length) return false;
  return built.links.every((link) => {
    const inside = built.units
      .map((unit, index) => ({ unit, index }))
      .filter(({ unit }) => unit.from >= link.contentFrom && unit.to <= link.contentTo);
    if (inside.length === 0) return true;
    const first = rendered.unitOut[inside[0]?.index ?? 0];
    const last = rendered.unitOut[inside[inside.length - 1]?.index ?? 0];
    if (!first || !last) return false;
    return tree.links.some((span) => span.from <= first.from && last.to <= span.to);
  });
}

function validate(built: Built, desired: MarkId[][], rendered: Rendered): boolean {
  const tree = parsed(rendered.text);
  return (
    unitsMatch(built, desired, rendered, tree) &&
    markersCovered(rendered, tree) &&
    linksIntact(built, rendered, tree)
  );
}

interface Budget {
  left: number;
}

function search(
  built: Built,
  desired: MarkId[][],
  choices: number[],
  index: number,
  budget: Budget,
): Rendered | null {
  if (index >= built.segments.length) {
    if (budget.left <= 0) return null;
    budget.left -= 1;
    const candidate = renderChosen(built, choices);
    return validate(built, desired, candidate) ? candidate : null;
  }
  const segment = built.segments[index];
  const count = segment?.wrappers.length ?? 1;
  for (let variant = 0; variant < count; variant += 1) {
    choices[index] = variant;
    const found = search(built, desired, choices, index + 1, budget);
    if (found) return found;
    if (budget.left <= 0) return null;
  }
  return null;
}

export function serializeLine(
  state: EditorState,
  line: Line,
  marks: MarkId[][],
): { text: string; unitOut: { from: number; to: number }[] } {
  const built = buildBuilt(state, line, marks);
  const greedy = renderChosen(built, greedyChoices(built));
  if (validate(built, marks, greedy)) return { text: greedy.text, unitOut: greedy.unitOut };
  for (const order of stackOrders()) {
    const candidate = renderStack(built, order);
    if (validate(built, marks, candidate)) {
      return { text: candidate.text, unitOut: candidate.unitOut };
    }
  }
  const choices = new Array<number>(built.segments.length).fill(0);
  const found = search(built, marks, choices, 0, { left: 180 });
  const picked = found ?? renderChosen(built, choices);
  return { text: picked.text, unitOut: picked.unitOut };
}
