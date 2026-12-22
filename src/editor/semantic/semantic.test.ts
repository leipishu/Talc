import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { canonicalPos, canonicalSet, lineEdge, moveByCharacter } from "./caret";
import { lineModel } from "./inline";
import {
  deleteBackwardPlan,
  deleteForwardPlan,
  deleteSelectionPlan,
  replaceSelectionPlan,
  splitPlan,
  type EditPlan,
} from "./plan";

function stateOf(doc: string): EditorState {
  return EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage })] });
}

function positions(doc: string): number[] {
  const state = stateOf(doc);
  return canonicalSet(lineModel(state, 1));
}

function apply(state: EditorState, plan: EditPlan | null): { text: string; caret: number } {
  if (!plan) throw new Error("expected a plan");
  const next = state.update({ changes: plan.changes }).state;
  return { text: next.doc.toString(), caret: plan.selection.anchor };
}

describe("semantic caret", () => {
  it("keeps caret positions on content boundaries only", () => {
    const state = stateOf("**你好**");
    expect(positions("**你好**")).toEqual([2, 3, 4]);
    expect(canonicalPos(state, 0)).toBe(2);
    expect(canonicalPos(state, 1)).toBe(2);
    expect(canonicalPos(state, 4)).toBe(4);
    expect(canonicalPos(state, 5)).toBe(4);
    expect(canonicalPos(state, 6)).toBe(4);
  });

  it("allows both sides of a run boundary", () => {
    const state = stateOf("**你好**世界");
    expect(positions("**你好**世界")).toEqual([2, 3, 4, 6, 7, 8]);
    expect(canonicalPos(state, 5)).toBe(4);
    expect(canonicalPos(state, 6)).toBe(6);
  });

  it("skips heading and list prefixes", () => {
    const heading = stateOf("## 标题");
    expect(canonicalPos(heading, 0)).toBe(3);
    expect(canonicalPos(heading, 2)).toBe(3);
    const task = stateOf("- [ ] **任务**");
    expect(canonicalPos(task, 0)).toBe(8);
    expect(canonicalPos(task, 4)).toBe(8);
  });

  it("moves by visible characters", () => {
    const state = stateOf("**你好**世界");
    expect(moveByCharacter(state, 2, 1)).toBe(3);
    expect(moveByCharacter(state, 4, 1)).toBe(7);
    expect(moveByCharacter(state, 6, -1)).toBe(3);
    expect(moveByCharacter(state, 2, -1)).toBeNull();
    expect(moveByCharacter(state, 8, 1)).toBeNull();
  });

  it("keeps link labels canonical and leaves destinations alone", () => {
    const state = stateOf("[文字](url)");
    expect(positions("[文字](url)")).toEqual([1, 2, 3]);
    expect(canonicalPos(state, 0)).toBe(1);
    expect(canonicalPos(state, 4)).toBe(3);
    expect(canonicalPos(state, 9)).toBe(3);
  });

  it("maps Home and End inside marks and prefixes", () => {
    const heading = stateOf("## **标题**");
    expect(lineEdge(heading, 7, "start")).toBe(5);
    expect(lineEdge(heading, 7, "end")).toBe(7);
    const plain = stateOf("abc");
    expect(lineEdge(plain, 1, "start")).toBe(0);
    expect(lineEdge(plain, 1, "end")).toBe(3);
  });
});

describe("semantic split", () => {
  it("splits bold text into two bold lines", () => {
    const state = stateOf("**你好**");
    const result = apply(state, splitPlan(state, 3));
    expect(result.text).toBe("**你**\n**好**");
    expect(result.caret).toBe(8);
  });

  it("closes marks at the end of a line", () => {
    const state = stateOf("**你好**");
    const result = apply(state, splitPlan(state, 4));
    expect(result.text).toBe("**你好**\n");
    expect(result.caret).toBe(7);
  });

  it("splits at a run boundary without orphaning markers", () => {
    const state = stateOf("**你好**世界");
    const result = apply(state, splitPlan(state, 4));
    expect(result.text).toBe("**你好**\n世界");
    expect(result.caret).toBe(7);
  });

  it("keeps formatting on the right when splitting before a run", () => {
    const state = stateOf("abc**你好**");
    const result = apply(state, splitPlan(state, 3));
    expect(result.text).toBe("abc\n**你好**");
    expect(result.caret).toBe(6);
  });
});

describe("semantic split with inline constructs", () => {
  it("handles nested emphasis", () => {
    const state = stateOf("***你好***");
    const result = apply(state, splitPlan(state, 4));
    expect(result.text).toBe("***你***\n***好***");
    expect(result.caret).toBe(11);
  });

  it("splits links into two links", () => {
    const state = stateOf("[文字](url)");
    const result = apply(state, splitPlan(state, 2));
    expect(result.text).toBe("[文](url)\n[字](url)");
  });

  it("splits inline code and strikethrough", () => {
    const code = stateOf("`code`");
    expect(apply(code, splitPlan(code, 3)).text).toBe("`co`\n`de`");
    const strike = stateOf("~~删除~~");
    expect(apply(strike, splitPlan(strike, 3)).text).toBe("~~删~~\n~~除~~");
  });

  it("leaves autolinks alone instead of cutting the URL", () => {
    const state = stateOf("<https://example.com>");
    expect(splitPlan(state, 10)).toBeNull();
  });

  it("repeats block prefixes", () => {
    const heading = stateOf("## **标题**");
    expect(apply(heading, splitPlan(heading, 6)).text).toBe("## **标**\n## **题**");
    const ordered = stateOf("1. **你好**");
    expect(apply(ordered, splitPlan(ordered, 6)).text).toBe("1. **你**\n2. **好**");
    const quote = stateOf("> *引用*");
    expect(apply(quote, splitPlan(quote, 4)).text).toBe("> *引*\n> *用*");
  });

  it("exits an empty list item", () => {
    const state = stateOf("- ");
    const result = apply(state, splitPlan(state, 2));
    expect(result.text).toBe("");
    expect(result.caret).toBe(0);
    const quoted = stateOf("> - ");
    const quotedResult = apply(quoted, splitPlan(quoted, 4));
    expect(quotedResult.text).toBe("> ");
    expect(quotedResult.caret).toBe(2);
  });
});

describe("semantic delete", () => {
  it("deletes a visible character instead of a marker", () => {
    const state = stateOf("**你好**");
    expect(apply(state, deleteBackwardPlan(state, 3))).toEqual({ text: "**好**", caret: 2 });
    expect(apply(state, deleteBackwardPlan(state, 4))).toEqual({ text: "**你**", caret: 3 });
    const afterPlain = stateOf("abc**你好**");
    expect(apply(afterPlain, deleteBackwardPlan(afterPlain, 5))).toEqual({
      text: "ab**你好**",
      caret: 2,
    });
  });

  it("removes empty marks together with their last character", () => {
    const state = stateOf("**a**");
    expect(apply(state, deleteBackwardPlan(state, 3))).toEqual({ text: "", caret: 0 });
    const spaced = stateOf("x **a**");
    expect(apply(spaced, deleteBackwardPlan(spaced, 5))).toEqual({ text: "x ", caret: 2 });
  });

  it("merges lines at block start without deleting markers", () => {
    const state = stateOf("abc\n**你好**");
    expect(apply(state, deleteBackwardPlan(state, 6))).toEqual({
      text: "abc**你好**",
      caret: 3,
    });
    const heading = stateOf("abc\n## **你好**");
    expect(apply(heading, deleteBackwardPlan(heading, 8))).toEqual({
      text: "abc**你好**",
      caret: 3,
    });
  });

  it("deletes the next visible character forward", () => {
    const state = stateOf("**你好**世界");
    expect(apply(state, deleteForwardPlan(state, 4))).toEqual({
      text: "**你好**界",
      caret: 6,
    });
    const lines = stateOf("**你好**\n世界");
    expect(apply(lines, deleteForwardPlan(lines, 4))).toEqual({
      text: "**你好**世界",
      caret: 4,
    });
  });

  it("deletes a selection and cleans up emptied marks", () => {
    const state = stateOf("**你好**世界");
    const result = apply(state, deleteSelectionPlan(state, 2, 7));
    expect(result).toEqual({ text: "界", caret: 0 });
  });

  it("deletes across lines and merges prefixes", () => {
    const state = stateOf("**你好**\n**世界**");
    const result = apply(state, deleteSelectionPlan(state, 2, 11));
    expect(result).toEqual({ text: "", caret: 0 });
    const partial = stateOf("**你好**\n## 世界");
    const cut = apply(partial, deleteSelectionPlan(partial, 2, 11));
    expect(cut.text).toBe("界");
  });
});

describe("semantic replace", () => {
  it("keeps the first character's formatting when replacing a whole span", () => {
    const state = stateOf("**你好**");
    expect(apply(state, replaceSelectionPlan(state, 2, 4, "X"))).toEqual({
      text: "**X**",
      caret: 3,
    });
  });

  it("keeps remaining marks when replacing part of a span", () => {
    const state = stateOf("**你好**");
    expect(apply(state, replaceSelectionPlan(state, 2, 3, "X"))).toEqual({
      text: "**X好**",
      caret: 3,
    });
  });

  it("lets typed markdown syntax define formatting over a selection", () => {
    const state = stateOf("**你好**");
    expect(apply(state, replaceSelectionPlan(state, 2, 4, "*"))).toEqual({
      text: "*",
      caret: 1,
    });
  });

  it("re-wraps formatting when a selection crosses out of a span", () => {
    const state = stateOf("**你好**世界");
    expect(apply(state, replaceSelectionPlan(state, 2, 7, "X"))).toEqual({
      text: "**X**界",
      caret: 3,
    });
  });
});

describe("Chinese punctuation emphasis rescue", () => {
  it("recognises bold whose content ends with punctuation before text", () => {
    const state = stateOf("**《标题》**说");
    const model = lineModel(state, 1);
    const strong = model.marks.filter((mark) => mark.kind === "strong");
    expect(strong.length).toBe(1);
    const first = strong[0];
    expect(first?.rescued).toBe(true);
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
    expect(lineModel(quotes, 1).marks.some((mark) => mark.kind === "strong" && mark.rescued)).toBe(
      true,
    );
    const brackets = stateOf("前面**（括号）**后面");
    expect(
      lineModel(brackets, 1).marks.some((mark) => mark.kind === "strong" && mark.rescued),
    ).toBe(true);
    const strike = stateOf("~~《标题》~~后面");
    expect(lineModel(strike, 1).marks.some((mark) => mark.kind === "strike" && mark.rescued)).toBe(
      true,
    );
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
