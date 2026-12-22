import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { relaxedEmphasis } from "../doc/markdownEmphasis";
import { lineModel } from "./semantic/inline";
import { markStats, planRewrite } from "./kit/inlineMark";

type MarkId = "bold" | "italic" | "strike" | "code";

function relaxedState(doc: string, from = 0, to = from) {
  return EditorState.create({
    doc,
    selection: { anchor: from, head: to },
    extensions: [markdown({ base: markdownLanguage, extensions: [relaxedEmphasis] })],
  });
}

function toggle(state: EditorState, id: MarkId, from: number, to: number): EditorState {
  const target = markStats(state, from, to, id) !== "all";
  const plan = planRewrite(state, from, to, id, target);
  if (!plan) return state;
  return state.update({ changes: plan.changes, selection: plan.selection }).state;
}

function rangeOfUnits(state: EditorState, start: number, end: number) {
  const line = state.doc.line(1);
  const units = lineModel(state, line).units;
  return { from: units[start]?.from ?? line.from, to: units[end - 1]?.to ?? line.to };
}

function unitTexts(state: EditorState): string[] {
  const line = state.doc.line(1);
  return lineModel(state, line).units.map((unit) => state.sliceDoc(unit.from, unit.to));
}

describe("多格式重叠与行内代码", () => {
  it("粗体+斜体里取消中间一段的某一种样式", () => {
    let state = relaxedState("***招股书自己披露***");
    state = toggle(state, "bold", 5, 9);
    expect(state.doc.toString()).toBe("***招股***_书自己披_***露***");
    state = relaxedState("***招股书自己披露***");
    state = toggle(state, "italic", 5, 9);
    expect(state.doc.toString()).toBe("***招股***__书自己披__***露***");
  });

  it("先加粗再设行内代码：代码独占，不再包着粗体", () => {
    let state = relaxedState("招股书自己披露");
    state = toggle(state, "bold", 0, 7);
    expect(state.doc.toString()).toBe("**招股书自己披露**");
    state = toggle(state, "code", 2, 9);
    expect(state.doc.toString()).toBe("`招股书自己披露`");
    // 对纯代码选区点加粗不产生任何变化
    expect(toggle(state, "bold", 1, 8).doc.toString()).toBe("`招股书自己披露`");
  });

  it("加粗 + 删除线后取消加粗，只留下删除线", () => {
    let state = relaxedState("招股书自己披露");
    state = toggle(state, "bold", 0, 7);
    state = toggle(state, "strike", 2, 9);
    expect(state.doc.toString()).toBe("**~~招股书自己披露~~**");
    state = toggle(state, "bold", 4, 11);
    expect(state.doc.toString()).toBe("~~招股书自己披露~~");
    state = toggle(state, "strike", 2, 9);
    expect(state.doc.toString()).toBe("招股书自己披露");
  });

  it("粗体与斜体区间重叠时也能干净输出", () => {
    let state = relaxedState("招股书自己披露");
    state = toggle(state, "bold", 0, 5);
    state = toggle(state, "italic", 4, 9);
    expect(state.doc.toString()).toBe("**招股**__*书自己*__披露");
    state = toggle(state, "italic", 9, 12);
    expect(state.doc.toString()).toBe("**招股书自己**披露");
  });
});

describe("反复操作与结构保持", () => {
  it("反复叠加与取消各种样式后文本不丢不重、格式可完全还原", () => {
    const doc = "甲乙丙丁戊己庚辛";
    let state = relaxedState(doc);
    const ops: ["bold" | "italic" | "strike" | "code", number, number][] = [
      ["bold", 0, 8],
      ["italic", 2, 6],
      ["strike", 1, 7],
      ["bold", 2, 4],
      ["italic", 0, 8],
      ["strike", 0, 8],
      ["bold", 0, 8],
      ["italic", 0, 8],
      ["strike", 0, 8],
    ];
    for (const [id, start, end] of ops) {
      const range = rangeOfUnits(state, start, end);
      state = toggle(state, id, range.from, range.to);
      expect(unitTexts(state).join("")).toBe(doc);
      expect(state.doc.toString()).not.toMatch(/\*{4,}|_{4,}|~{4,}/);
    }
    // 最后统一设成行内代码：其余格式必须全部让位
    const all = rangeOfUnits(state, 0, 8);
    state = toggle(state, "code", all.from, all.to);
    expect(state.doc.toString()).toBe("`甲乙丙丁戊己庚辛`");
    const line = state.doc.line(1);
    for (const unit of lineModel(state, line).units) {
      const kinds = unit.marks.map((mark) => mark.kind);
      expect(kinds.includes("code")).toBe(true);
      expect(kinds.some((kind) => kind === "strong" || kind === "em" || kind === "strike")).toBe(
        false,
      );
    }
    state = toggle(state, "code", 1, 10);
    expect(state.doc.toString()).toBe(doc);
  });
});

describe("样式开关循环", () => {
  it("每种样式整段开关两轮后回到原文", () => {
    const doc = "招股书自己披露";
    for (const id of ["bold", "italic", "strike", "code"] as const) {
      let state = relaxedState(doc);
      for (let round = 0; round < 3; round += 1) {
        const range = rangeOfUnits(state, 0, 7);
        state = toggle(state, id, range.from, range.to);
        expect(unitTexts(state).join("")).toBe(doc);
        const on = rangeOfUnits(state, 0, 7);
        state = toggle(state, id, on.from, on.to);
        expect(state.doc.toString()).toBe(doc);
      }
    }
  });
});

describe("链接与代码边界", () => {
  it("只给链接文字加格式时标记留在标签内部", () => {
    let state = relaxedState("前[文字](url)后");
    // 链接文字在 2..4（前[文字]）
    state = toggle(state, "bold", 2, 4);
    expect(state.doc.toString()).toBe("前[**文字**](url)后");
    state = relaxedState("前[文字](url)后");
    state = toggle(state, "code", 2, 4);
    expect(state.doc.toString()).toBe("前[`文字`](url)后");
  });

  it("行内代码与粗体互斥：代码中间的粗体不会残留", () => {
    let state = relaxedState("**前中后**");
    state = toggle(state, "code", 3, 4);
    expect(state.doc.toString()).toBe("**前**`中`**后**");
    state = toggle(state, "bold", 5, 8);
    expect(state.doc.toString()).toBe("**前**`中`**后**");
  });

  it("跨越链接加粗不会破坏链接结构", () => {
    let state = relaxedState("前[文字](url)后");
    state = toggle(state, "bold", 0, state.doc.length);
    const text = state.doc.toString();
    expect(text).toContain("[");
    expect(text).toContain("](url)");
    const line = state.doc.line(1);
    expect(lineModel(state, line).marks.some((mark) => mark.kind === "link")).toBe(true);
    expect(unitTexts(state).join("")).toBe("前文字后");
  });
});
