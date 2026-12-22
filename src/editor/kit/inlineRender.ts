/** 行内格式序列化的两种渲染方式：逐段独立包裹（贪心 / 搜索）与栈式嵌套。 */

import type { Built, Node, Rendered, Segment, Wrapper } from "./inlineSerialize";
import type { MarkId } from "./inlineMark";

const TOKENS: Record<"bold" | "italic" | "strike", string[]> = {
  bold: ["**", "__"],
  italic: ["*", "_"],
  strike: ["~~"],
};
const STACK_ORDERS: MarkId[][] = [
  ["strike", "bold", "italic"],
  ["strike", "italic", "bold"],
];

export function codeWrapper(text: string): Wrapper {
  const runs = text.match(/`+/g) ?? [];
  const fence = "`".repeat(Math.max(1, ...runs.map((run) => run.length + 1)));
  const pad = /^`|`$|^\s|\s$/.test(text) ? " " : "";
  return { prefix: fence + pad, suffix: pad + fence, outer: "`" };
}

interface Canvas {
  text: string;
  unitOut: { from: number; to: number }[];
  markers: { from: number; to: number }[];
  appendMarker(value: string): void;
}

function canvas(): Canvas {
  return {
    text: "",
    unitOut: [],
    markers: [],
    appendMarker(value) {
      if (!value) return;
      this.markers.push({ from: this.text.length, to: this.text.length + value.length });
      this.text += value;
    },
  };
}

function unitTexts(built: Built): string[] {
  return built.units.map((unit) => built.state.sliceDoc(unit.from, unit.to));
}

function placeFixed(out: Canvas, built: Built, node: Node): void {
  if (node.kind !== "fixed") return;
  const from = node.from;
  const to = node.to;
  if (from !== undefined && to !== undefined) {
    built.units.forEach((unit, index) => {
      if (unit.from < from || unit.to > to) return;
      const offset = out.text.length + (unit.from - from);
      out.unitOut[index] = { from: offset, to: offset + (unit.to - unit.from) };
    });
  }
  out.text += node.text;
}

function appendUnits(out: Canvas, built: Built, texts: string[], indices: number[]): void {
  for (const index of indices) {
    const unit = built.units[index];
    if (!unit) continue;
    const value = texts[index] ?? "";
    out.unitOut[index] = { from: out.text.length, to: out.text.length + value.length };
    out.text += value;
  }
}

export function renderChosen(built: Built, choices: number[]): Rendered {
  const out = canvas();
  const texts = unitTexts(built);
  const walk = (list: Node[]): void => {
    for (const node of list) {
      if (node.kind === "fixed") {
        placeFixed(out, built, node);
      } else if (node.kind === "link") {
        out.text += node.open;
        walk(node.children);
        out.text += node.close;
      } else {
        const segment = built.segments[node.index];
        const wrapper = segment?.wrappers[choices[node.index] ?? 0] ?? segment?.wrappers[0];
        if (!segment || !wrapper) continue;
        out.appendMarker(wrapper.prefix);
        appendUnits(out, built, texts, segment.units);
        out.appendMarker(wrapper.suffix);
      }
    }
  };
  walk(built.nodes);
  return { text: out.text, unitOut: out.unitOut, markers: out.markers };
}

function closeMark(out: Canvas, mark: MarkId | undefined): void {
  if (mark && mark !== "code") out.appendMarker(TOKENS[mark][0] ?? "");
}

function openMark(out: Canvas, mark: MarkId): void {
  if (mark !== "code") out.appendMarker(TOKENS[mark][0] ?? "");
}

function stackSegment(
  out: Canvas,
  segment: Segment | undefined,
  stack: MarkId[],
  order: MarkId[],
  append: (indices: number[]) => void,
): void {
  if (!segment) return;
  if (segment.marks.includes("code")) {
    while (stack.length > 0) closeMark(out, stack.pop());
    const wrapper = codeWrapper(segment.text);
    out.appendMarker(wrapper.prefix);
    append(segment.units);
    out.appendMarker(wrapper.suffix);
    return;
  }
  const desired = order.filter((mark) => segment.marks.includes(mark));
  let common = 0;
  while (common < stack.length && common < desired.length && stack[common] === desired[common]) {
    common += 1;
  }
  while (stack.length > common) closeMark(out, stack.pop());
  for (let index = common; index < desired.length; index += 1) {
    const mark = desired[index];
    if (!mark) continue;
    openMark(out, mark);
    stack.push(mark);
  }
  append(segment.units);
}

export function renderStack(built: Built, order: MarkId[]): Rendered {
  const out = canvas();
  const texts = unitTexts(built);
  const append = (indices: number[]) => appendUnits(out, built, texts, indices);
  const walk = (list: Node[]): void => {
    const stack: MarkId[] = [];
    const closeAll = () => {
      while (stack.length > 0) closeMark(out, stack.pop());
    };
    for (const node of list) {
      if (node.kind === "segment") {
        stackSegment(out, built.segments[node.index], stack, order, append);
        continue;
      }
      closeAll();
      if (node.kind === "fixed") {
        placeFixed(out, built, node);
      } else {
        out.text += node.open;
        walk(node.children);
        out.text += node.close;
      }
    }
    closeAll();
  };
  walk(built.nodes);
  return { text: out.text, unitOut: out.unitOut, markers: out.markers };
}

export function stackOrders(): MarkId[][] {
  return STACK_ORDERS;
}

function chooseWrapper(segment: Segment, previous: string): { index: number; outer: string } {
  const index = segment.wrappers.findIndex(
    (wrapper) => wrapper.outer !== "" && wrapper.outer !== previous,
  );
  const chosen = index >= 0 ? index : 0;
  return { index: chosen, outer: segment.wrappers[chosen]?.outer ?? "" };
}

/** 逐段独立包裹的贪心选择：相邻段的外层标记字符尽量不同，避免拼出 `****` 长串。 */
export function greedyChoices(built: Built): number[] {
  const choices = new Array<number>(built.segments.length).fill(0);
  const walk = (list: Node[]): void => {
    let previous = "";
    for (const node of list) {
      if (node.kind === "fixed") {
        previous = "";
        continue;
      }
      if (node.kind === "link") {
        walk(node.children);
        previous = "";
        continue;
      }
      const segment = built.segments[node.index];
      if (!segment) continue;
      const chosen = chooseWrapper(segment, previous);
      choices[node.index] = chosen.index;
      previous = chosen.outer;
    }
  };
  walk(built.nodes);
  return choices;
}
