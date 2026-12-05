import { describe, expect, it } from "vitest";
import { bestScore, fuzzy } from "./fuzzy";

describe("fuzzy：子序列命中的排序依据", () => {
  it("空查询匹配一切，分数为 0", () => {
    expect(fuzzy("任意文本", "")).toEqual({ score: 0, at: [] });
    expect(fuzzy("任意文本", "   ")).toEqual({ score: 0, at: [] });
  });

  it("按顺序逐字命中，并给出加粗用的下标", () => {
    expect(fuzzy("设计模式", "设计")?.at).toEqual([0, 1]);
    expect(fuzzy("设计模式", "模式")?.at).toEqual([2, 3]);
  });

  it("缺一个字就是不命中", () => {
    expect(fuzzy("abc", "abd")).toBeNull();
    expect(fuzzy("设计模式", "设模式？")).toBeNull();
  });

  it("连续命中比跳着命中分高", () => {
    const contiguous = fuzzy("abc", "abc")?.score ?? 0;
    const scattered = fuzzy("a_b_c", "abc")?.score ?? 0;
    expect(contiguous).toBeGreaterThan(scattered);
  });

  it("前缀命中比零散命中分高", () => {
    const prefix = fuzzy("笔记系统", "笔记")?.score ?? 0;
    const middle = fuzzy("我的笔记系统", "笔记")?.score ?? 0;
    expect(prefix).toBeGreaterThan(middle);
  });

  it("大小写不敏感", () => {
    expect(fuzzy("README", "readme")).not.toBeNull();
    expect(fuzzy("readme", "README")).not.toBeNull();
  });

  it("查询里的空格不参与匹配", () => {
    expect(fuzzy("hello world", "h w")?.at).toEqual([0, 6]);
  });
});

describe("bestScore：标题 > 别名 > 路径", () => {
  it("标题与路径都能命中时取标题的分", () => {
    const title = bestScore("笔记", [], "随便/笔记.md", "笔记");
    const pathOnly = bestScore("无关", [], "随便/笔记.md", "笔记");
    expect(title).not.toBeNull();
    expect(pathOnly).not.toBeNull();
    expect(title ?? 0).toBeGreaterThan(pathOnly ?? 0);
  });

  it("别名比路径权重高", () => {
    const alias = bestScore("无关", ["笔记"], "随便/笔记.md", "笔记");
    const path = bestScore("无关", [], "随便/笔记.md", "笔记");
    expect(alias ?? 0).toBeGreaterThan(path ?? 0);
  });

  it("一处都不命中时返回 null", () => {
    expect(bestScore("笔记", ["日记"], "随便/笔记.md", "zzz")).toBeNull();
  });
});
