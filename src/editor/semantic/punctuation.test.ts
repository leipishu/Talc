import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { relaxedEmphasis } from "../../doc/markdownEmphasis";
import { canonicalPos } from "./caret";
import { lineModel } from "./inline";
import { replaceSelectionPlan, spacePlan, splitPlan, type EditPlan } from "./plan";

function stateOf(doc: string): EditorState {
  return EditorState.create({
    doc,
    extensions: [markdown({ base: markdownLanguage, extensions: [relaxedEmphasis] })],
  });
}

function apply(state: EditorState, plan: EditPlan | null): { text: string; caret: number } {
  if (!plan) throw new Error("expected a plan");
  const next = state.update({ changes: plan.changes }).state;
  return { text: next.doc.toString(), caret: plan.selection.anchor };
}

describe("Chinese punctuation emphasis rescue", () => {
  it("recognises bold whose content ends with punctuation before text", () => {
    const state = stateOf("**《标题》**说");
    const model = lineModel(state, 1);
    const strong = model.marks.filter((mark) => mark.kind === "strong");
    expect(strong.length).toBe(1);
    const first = strong[0];
    expect(state.sliceDoc(first?.contentFrom ?? 0, first?.contentTo ?? 0)).toBe("《标题》");
    expect(model.units.map((unit) => state.sliceDoc(unit.from, unit.to))).toEqual([
      "《",
      "标",
      "题",
      "》",
      "说",
    ]);
    expect(model.units[0]?.marks.some((mark) => mark.kind === "strong")).toBe(true);
    expect(model.units[4]?.marks.length).toBe(0);
    expect(canonicalPos(state, 0)).toBe(2);
    expect(canonicalPos(state, 7)).toBe(6);
  });

  it("handles quotes and opening punctuation after text", () => {
    const quotes = stateOf("**“引号”**说");
    expect(quotes.doc.toString()).toBe("**“引号”**说");
    expect(lineModel(quotes, 1).marks.some((mark) => mark.kind === "strong")).toBe(true);
    const brackets = stateOf("前面**（括号）**后面");
    expect(lineModel(brackets, 1).marks.some((mark) => mark.kind === "strong")).toBe(true);
    const strike = stateOf("~~《标题》~~后面");
    expect(lineModel(strike, 1).marks.some((mark) => mark.kind === "strike")).toBe(true);
  });

  it("splits rescued bold into two bold lines", () => {
    const state = stateOf("**《标题》**说");
    const result = apply(state, splitPlan(state, 4));
    expect(result.text).toBe("**《标**\n**题》**说");
  });

  it("leaves spaced markers and intraword underscores alone", () => {
    expect(lineModel(stateOf("a * b * c"), 1).marks.length).toBe(0);
    expect(lineModel(stateOf("foo_bar_baz"), 1).marks.length).toBe(0);
  });
});

describe("whitespace around inline marks", () => {
  it("moves whitespace out of markers when splitting", () => {
    for (const pos of [7, 8]) {
      const state = stateOf("**these limits**");
      const plan = splitPlan(state, pos);
      if (!plan) throw new Error("expected split plan");
      const next = state.update({ changes: plan.changes }).state;
      expect(next.doc.toString()).toBe("**these**\n **limits**");
      expect(lineModel(next, 1).marks.some((mark) => mark.kind === "strong")).toBe(true);
      expect(lineModel(next, 2).marks.some((mark) => mark.kind === "strong")).toBe(true);
    }
  });

  it("keeps a quoted bold line valid when split before a space", () => {
    const state = stateOf("> **“Our internal research models do not have these limits.”**");
    const pos = state.doc.toString().indexOf(" limits");
    const plan = splitPlan(state, pos);
    if (!plan) throw new Error("expected split plan");
    const next = state.update({ changes: plan.changes }).state;
    expect(next.doc.toString()).toBe(
      "> **“Our internal research models do not have these**\n>  **limits.”**",
    );
    const line = next.doc.line(2);
    const mark = lineModel(next, line).marks.find((item) => item.kind === "strong");
    expect(mark).toBeDefined();
    expect(
      line.text.slice((mark?.contentFrom ?? 0) - line.from, (mark?.contentTo ?? 0) - line.from),
    ).toBe("limits.”");
  });
});

describe("whitespace at mark boundaries", () => {
  it("moves typed spaces outside markers at content edges", () => {
    const state = stateOf("**你好**");
    const end = spacePlan(state, 4, " ");
    if (!end) throw new Error("expected space plan");
    expect(apply(state, end)).toEqual({ text: "**你好** ", caret: 7 });
    const start = spacePlan(state, 2, " ");
    if (!start) throw new Error("expected space plan");
    expect(apply(state, start)).toEqual({ text: " **你好**", caret: 1 });
  });

  it("moves typed spaces outside nested marks too", () => {
    const state = stateOf("***x***");
    const end = spacePlan(state, 4, " ");
    if (!end) throw new Error("expected space plan");
    expect(apply(state, end)).toEqual({ text: "***x*** ", caret: 8 });
    const start = spacePlan(state, 3, " ");
    if (!start) throw new Error("expected space plan");
    expect(apply(state, start)).toEqual({ text: " ***x***", caret: 1 });
  });

  it("puts replacement whitespace outside re-wrapped markers", () => {
    const state = stateOf("**你好**");
    const plan = replaceSelectionPlan(state, 2, 4, " x ");
    if (!plan) throw new Error("expected replace plan");
    const result = apply(state, plan);
    expect(result.text).toBe(" **x** ");
    expect(result.caret).toBe(4);
  });

  it("does not create overlapping emphasis spans for punctuation-heavy text", () => {
    const state = stateOf("**《生化危机》**里的保护伞公司**唯一有能力管理风险的人**");
    const marks = lineModel(state, 1).marks.filter((mark) => mark.kind === "strong");
    expect(marks.length).toBe(2);
    expect(marks[0]?.nodeTo).toBeLessThanOrEqual(marks[1]?.nodeFrom ?? 0);
  });
});
