import { describe, expect, it } from "vitest";
import { diffMarks, sameMarks } from "./gitDiffModel";

/** 行级 diff 的语义约定：
 *  - 只有插入的段 = 新增（绿条）
 *  - 有删有插的段 = 修改（蓝条），删得更多时才补一个删除点
 *  - 纯删除 = 删除点，落在删除发生的位置之后那一行
 *  「改一行」必须只剩蓝条：多出来的红点是这一版要修掉的噪声。 */
describe("git diff 行标", () => {
  it("改一行只有修改，不再多点一个删除点", () => {
    const marks = diffMarks(["a", "old", "c"], ["a", "new", "c"]);
    expect([...marks.modified]).toEqual([2]);
    expect([...marks.added]).toEqual([]);
    expect([...marks.deleted]).toEqual([]);
  });

  it("纯新增标绿", () => {
    const marks = diffMarks(["a", "b"], ["a", "b1", "b2", "b"]);
    expect([...marks.added]).toEqual([2, 3]);
    expect([...marks.modified]).toEqual([]);
    expect([...marks.deleted]).toEqual([]);
  });

  it("纯删除标在删除位置之后那一行", () => {
    const marks = diffMarks(["a", "b", "c", "d"], ["a", "d"]);
    expect([...marks.deleted]).toEqual([2]);
    expect([...marks.added]).toEqual([]);
    expect([...marks.modified]).toEqual([]);
  });

  it("一行拆成三行算修改，不加删除点", () => {
    const marks = diffMarks(["a", "x", "b"], ["a", "p", "q", "r", "b"]);
    expect([...marks.modified]).toEqual([2, 3, 4]);
    expect([...marks.deleted]).toEqual([]);
  });

  it("三行并成一行算修改，删除点落在这一行上", () => {
    const marks = diffMarks(["a", "x", "y", "z", "b"], ["a", "p", "b"]);
    expect([...marks.modified]).toEqual([2]);
    expect([...marks.deleted]).toEqual([2]);
  });

  it("多处改动各自成段", () => {
    const marks = diffMarks(
      ["a", "b", "c", "d", "e", "f", "g"],
      ["a", "B", "c", "d", "e", "f", "g", "h"],
    );
    expect([...marks.modified]).toEqual([2]);
    expect([...marks.added]).toEqual([8]);
  });

  it("未跟踪文件（空基线）整篇算新增", () => {
    const marks = diffMarks([], ["a", "b", "c"]);
    expect([...marks.added]).toEqual([1, 2, 3]);
    expect([...marks.modified]).toEqual([]);
  });

  it("文本没变就没有标记", () => {
    const marks = diffMarks(["a", "b"], ["a", "b"]);
    expect(marks.added.size + marks.modified.size + marks.deleted.size).toBe(0);
  });

  it("文末删除夹到最后一行", () => {
    const marks = diffMarks(["a", "b", "c"], ["a", "b"]);
    expect([...marks.deleted]).toEqual([2]);
  });

  it("改动过大时退回整段算改过，不抛错", () => {
    const base = Array.from({ length: 800 }, (_, i) => `old ${i}`);
    const next = Array.from({ length: 800 }, (_, i) => `new ${i}`);
    const marks = diffMarks(base, next);
    expect(marks.modified.size).toBe(800);
    expect(marks.deleted.size).toBe(0);
  });
});

describe("删除点里的原文", () => {
  it("纯删除记下被删的那几行", () => {
    const marks = diffMarks(["a", "b", "c", "d"], ["a", "d"]);
    expect(marks.removed.get(2)).toBe("b\nc");
  });

  it("整篇删空时原文是整个基线", () => {
    const marks = diffMarks(["a", "b"], []);
    expect([...marks.deleted]).toEqual([1]);
    expect(marks.removed.get(1)).toBe("a\nb");
  });

  it("三行并成一行时记下被并掉的三行", () => {
    const marks = diffMarks(["a", "x", "y", "z", "b"], ["a", "p", "b"]);
    expect(marks.removed.get(2)).toBe("x\ny\nz");
  });

  it("没有删除点就没有原文", () => {
    expect(diffMarks(["a", "b"], ["a", "B"]).removed.size).toBe(0);
  });
});

describe("行标比较", () => {
  it("内容一样就是一样", () => {
    const left = diffMarks(["a", "b"], ["a", "B"]);
    const right = diffMarks(["a", "b"], ["a", "B"]);
    expect(sameMarks(left, right)).toBe(true);
  });

  it("差一行就不一样", () => {
    expect(sameMarks(diffMarks(["a", "b"], ["a", "B"]), diffMarks(["a"], ["a", "b"]))).toBe(false);
  });
});
