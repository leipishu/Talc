import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { toggleKind } from "./format";
import { activeFormats } from "./kit/activeFormats";

describe("toggleKind", () => {
  it("已经全部带这种前缀时剥离", () => {
    expect(toggleKind(["- 条目"], "bullet")).toEqual(["条目"]);
    expect(toggleKind(["# 标题"], "h1")).toEqual(["标题"]);
    expect(toggleKind(["- [ ] 任务"], "task")).toEqual(["任务"]);
  });

  it("换成另一种前缀时先把原来的剥掉（列表与标题互斥）", () => {
    expect(toggleKind(["# 标题"], "bullet")).toEqual(["- 标题"]);
    expect(toggleKind(["- 条目"], "h1")).toEqual(["# 条目"]);
    expect(toggleKind(["> 引用"], "h2")).toEqual(["## 引用"]);
    expect(toggleKind(["- [ ] 任务"], "bullet")).toEqual(["- 任务"]);
    expect(toggleKind(["- 条目"], "task")).toEqual(["- [ ] 条目"]);
  });

  it("标题换级别是替换而不是叠加", () => {
    expect(toggleKind(["## 二级"], "h1")).toEqual(["# 二级"]);
  });

  it("有序列表逐行编号", () => {
    expect(toggleKind(["a", "b", "c"], "ordered")).toEqual(["1. a", "2. b", "3. c"]);
  });

  it("多行前缀不一致时统一成新前缀", () => {
    expect(toggleKind(["# 标题", "- 条目"], "quote")).toEqual(["> 标题", "> 条目"]);
  });

  it("缩进保留，不被当成前缀吃掉", () => {
    expect(toggleKind(["  - 条目"], "bullet")).toEqual(["  条目"]);
    expect(toggleKind(["  条目"], "bullet")).toEqual(["  - 条目"]);
  });

  it("引用里的列表：点无序列表就是去掉引用、留下列表", () => {
    expect(toggleKind(["> - 条目"], "bullet")).toEqual(["- 条目"]);
  });
});

function stateOf(doc: string, from: number, to = from) {
  return EditorState.create({ doc, selection: { anchor: from, head: to } });
}

describe("activeFormats", () => {
  it("行内标记：选中被包住的那段才算", () => {
    const doc = "**粗体** 与 普通";
    expect(activeFormats(stateOf(doc, 2, 4)).has("bold")).toBe(true);
    expect(activeFormats(stateOf(doc, 8, 10)).has("bold")).toBe(false);
  });

  it("粗体里的星号不会被当成斜体", () => {
    expect(activeFormats(stateOf("**粗体**", 2, 4)).has("italic")).toBe(false);
  });

  it("块级前缀：光标落在那一行就算", () => {
    expect(activeFormats(stateOf("# 标题", 3)).has("h1")).toBe(true);
    expect(activeFormats(stateOf("## 标题", 4)).has("h2")).toBe(true);
    expect(activeFormats(stateOf("> 引用", 3)).has("quote")).toBe(true);
    expect(activeFormats(stateOf("1. 条目", 4)).has("ordered")).toBe(true);
  });

  it("任务列表不会再亮成无序列表", () => {
    const active = activeFormats(stateOf("- [ ] 任务", 6));
    expect(active.has("task")).toBe(true);
    expect(active.has("bullet")).toBe(false);
  });

  it("多行前缀不一致时不亮任何块级格式", () => {
    const doc = "# 标题\n- 条目";
    const active = activeFormats(stateOf(doc, 0, doc.length));
    expect(active.has("h1")).toBe(false);
    expect(active.has("bullet")).toBe(false);
  });

  it("空选区不判定行内标记", () => {
    expect(activeFormats(stateOf("**粗体**", 2)).has("bold")).toBe(false);
  });
});
