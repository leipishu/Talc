import { describe, expect, it } from "vitest";
import { Text } from "@codemirror/state";
import { planListMove } from "./listMove";

interface Range {
  from: number;
  to: number;
}

function lineRange(text: string, line: number): Range {
  const lines = text.split("\n");
  let from = 0;
  for (let index = 0; index < line - 1; index += 1) from += lines[index].length + 1;
  return { from, to: from + lines[line - 1].length };
}

function move(
  text: string,
  drag: { line: number; indent: string },
  drop: { line?: number; atEnd?: boolean; indent: string },
): { text: string; anchor: number } | null {
  const doc = Text.of(text.split("\n"));
  const range = lineRange(text, drag.line);
  const pos = drop.atEnd ? text.length : lineRange(text, drop.line ?? 1).from;
  const result = planListMove(
    doc,
    { ...range, last: drag.line, indent: drag.indent },
    { pos, indent: drop.indent },
  );
  if (!result) return null;
  return { text: result.changes.apply(doc).toString(), anchor: result.anchor };
}

describe("planListMove 无序列表", () => {
  it("把第一个顶级项拖成第二个的子项（三个顶级项）", () => {
    const text = "- 甲\n- 乙\n- 丙";
    expect(move(text, { line: 1, indent: "" }, { line: 3, indent: "  " })?.text).toBe(
      "- 乙\n  - 甲\n- 丙",
    );
  });

  it("最后一个顶级项原地缩进成上一项的子项", () => {
    const text = "- 甲\n- 乙\n- 丙";
    expect(move(text, { line: 3, indent: "" }, { line: 3, indent: "  " })?.text).toBe(
      "- 甲\n- 乙\n  - 丙",
    );
  });

  it("拖到文末且原文有尾换行：保留尾换行", () => {
    const text = "- 甲\n- 乙\n- 丙\n";
    expect(move(text, { line: 1, indent: "" }, { atEnd: true, indent: "  " })?.text).toBe(
      "- 乙\n- 丙\n  - 甲\n",
    );
  });

  it("拖到文末且原文没有尾换行：补分隔换行、不额外加尾换行", () => {
    const text = "- 甲\n- 乙\n- 丙";
    expect(move(text, { line: 1, indent: "" }, { atEnd: true, indent: "  " })?.text).toBe(
      "- 乙\n- 丙\n  - 甲",
    );
  });

  it("把没有尾换行的最后一项拖到最前面：不会和下一行粘连", () => {
    const text = "- 甲\n- 乙\n- 丙";
    expect(move(text, { line: 3, indent: "" }, { line: 1, indent: "" })?.text).toBe(
      "- 丙\n- 甲\n- 乙",
    );
  });

  it("原地不改缩进等于没拖", () => {
    const text = "- 甲\n- 乙";
    expect(move(text, { line: 1, indent: "" }, { line: 1, indent: "" })).toBeNull();
  });

  it("把无尾换行的最后一项拖到紧邻它前面的空行：按原地处理不崩溃", () => {
    const text = "- 甲\n\n- 丙";
    expect(move(text, { line: 3, indent: "" }, { line: 2, indent: "" })).toBeNull();
  });
});

describe("planListMove 有序列表", () => {
  it("三个顶级项时把中间项拖成最后一项的子项：重排编号且不崩", () => {
    const text = "1. 甲\n2. 乙\n3. 丙";
    expect(move(text, { line: 2, indent: "" }, { atEnd: true, indent: "   " })?.text).toBe(
      "1. 甲\n2. 丙\n   1. 乙",
    );
  });

  it("原地缩进成子项：新子列表从 1 起，原列表续号", () => {
    const text = "1. 甲\n2. 乙\n3. 丙";
    expect(move(text, { line: 2, indent: "" }, { line: 2, indent: "   " })?.text).toBe(
      "1. 甲\n   1. 乙\n2. 丙",
    );
  });

  it("列表从 3 开始时保留原首号，新子列表仍从 1 起", () => {
    const text = "3. 甲\n4. 乙\n5. 丙";
    expect(move(text, { line: 1, indent: "" }, { atEnd: true, indent: "   " })?.text).toBe(
      "3. 乙\n4. 丙\n   1. 甲",
    );
  });

  it("把子项拖回顶级会并入外层列表并续号", () => {
    const text = "1. 甲\n   1. 甲一\n2. 乙";
    expect(move(text, { line: 2, indent: "   " }, { line: 2, indent: "" })?.text).toBe(
      "1. 甲\n2. 甲一\n3. 乙",
    );
  });

  it("跨空行拖进另一个列表：沿用目标列表首号", () => {
    const text = "1. 甲\n2. 乙\n\n5. 丙\n6. 丁";
    expect(move(text, { line: 1, indent: "" }, { line: 4, indent: "" })?.text).toBe(
      "1. 乙\n\n5. 甲\n6. 丙\n7. 丁",
    );
  });
});
