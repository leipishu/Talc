import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { toggleKind } from "./format";
import { activeFormats } from "./kit/activeFormats";
import { enclosing, coveredSpan, linkSpan, splitMark, stripMarks } from "./kit/markState";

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

  it("只选中加粗段的一部分也算加粗（工具栏不能灭）", () => {
    // "**加粗文字很多**"：内容在 2..8，选中间一段
    expect(activeFormats(stateOf("**加粗文字很多**", 4, 6)).has("bold")).toBe(true);
    // 贴住内容开头选一半
    expect(activeFormats(stateOf("**加粗文字很多**", 2, 4)).has("bold")).toBe(true);
    // 贴住内容结尾选一半
    expect(activeFormats(stateOf("**加粗文字很多**", 6, 8)).has("bold")).toBe(true);
  });

  it("两段粗体之间的普通文字不算粗体", () => {
    expect(activeFormats(stateOf("**甲** 中间 **乙**", 7, 9)).has("bold")).toBe(false);
  });

  it("选中整段（含两侧星号）也算加粗，点下去是取消", () => {
    const doc = "**加粗文字** 普通";
    expect(activeFormats(stateOf(doc, 0, 8)).has("bold")).toBe(true);
  });

  it("只与一段部分重叠不算加粗（点下去是整体加粗，不是取消）", () => {
    const doc = "**加粗文字** 普通";
    expect(activeFormats(stateOf(doc, 4, 9)).has("bold")).toBe(false);
  });
});

describe("splitMark", () => {
  const bold = { before: "**", after: "**" };
  const doc = "**加粗文字很多**";

  /** 取选区所在的标记区间；取不到直接让测试失败，省掉一堆非空断言。 */
  function spanOf(from: number, to: number) {
    const span = enclosing(stateOf(doc, from, to), from, to, bold);
    if (!span) throw new Error("选区不在标记里");
    return span;
  }

  it("选中段两边都有正文：两端各断一次", () => {
    const span = spanOf(4, 6);
    expect(span).toEqual({ contentFrom: 2, contentTo: 8 });
    const split = splitMark(4, 6, span, bold);
    expect(split?.changes).toEqual([
      { from: 4, insert: "**" },
      { from: 6, insert: "**" },
    ]);
    // 断完之后：**加粗****文字很多**，选中的"文字"仍在选区里
    expect(split?.anchor).toBe(6);
    expect(split?.head).toBe(8);
  });

  it("贴住内容开头：删掉原来的开标记，右边补一个", () => {
    // 只补一个 `**` 会留下 `**标识**动效**`，最后那对星号落单、显示成正文
    expect(splitMark(2, 4, spanOf(2, 4), bold)?.changes).toEqual([
      { from: 0, to: 2, insert: "" },
      { from: 4, insert: "**" },
    ]);
  });

  it("贴住内容结尾：左边补一个，删掉原来的收标记", () => {
    expect(splitMark(6, 8, spanOf(6, 8), bold)?.changes).toEqual([
      { from: 6, insert: "**" },
      { from: 8, to: 10, insert: "" },
    ]);
  });

  it("正好是整段内容：不拆（交给整段剥离那条路）", () => {
    expect(splitMark(2, 8, spanOf(2, 8), bold)).toBeNull();
  });
});

describe("linkSpan", () => {
  /** 链接要靠语法树认，所以这份状态得挂 markdown 解析器。 */
  function mdState(doc: string, from: number, to = from) {
    return EditorState.create({
      doc,
      selection: { anchor: from, head: to },
      extensions: [markdown()],
    });
  }

  it("markdown 链接：节点、文字、URL 三段各自归位", () => {
    const doc = "看 [雷劈树](https://example.com) 结尾";
    const span = linkSpan(mdState(doc, 4, 6), 4, 6);
    expect(span?.kind).toBe("md");
    expect(doc.slice(span?.labelFrom, span?.labelTo)).toBe("雷劈树");
    expect(doc.slice(span?.targetFrom, span?.targetTo)).toBe("https://example.com");
    expect(doc.slice(span?.from, span?.to)).toBe("[雷劈树](https://example.com)");
  });

  it("双链：别名取显示的那一半，目标取 `|` 之前", () => {
    const doc = "参考 [[项目/设计|设计稿]] 结尾";
    const span = linkSpan(mdState(doc, 5), 5, 5);
    expect(span?.kind).toBe("wiki");
    expect(doc.slice(span?.labelFrom, span?.labelTo)).toBe("设计稿");
    expect(doc.slice(span?.targetFrom, span?.targetTo)).toBe("项目/设计");
  });

  it("光标不在链接里时返回 null", () => {
    expect(linkSpan(mdState("看 [文字](https://x) 结尾", 1), 1, 1)).toBeNull();
  });
});

describe("coveredSpan / stripMarks", () => {
  const bold = { before: "**", after: "**" };
  const doc = "**加粗文字** 普通";

  it("选区盖住整段（含星号）时能找到它", () => {
    expect(coveredSpan(stateOf(doc, 0, 8), 0, 8, bold)).toEqual({
      from: 0,
      to: 8,
      contentFrom: 2,
      contentTo: 6,
    });
  });

  it("只盖住一半不算盖住整段", () => {
    expect(coveredSpan(stateOf(doc, 2, 8), 2, 8, bold)).toBeNull();
    expect(coveredSpan(stateOf(doc, 4, 9), 4, 9, bold)).toBeNull();
  });

  it("选区里顺带包含一段加粗不算「选中了这一段」", () => {
    // 整段话里有一个加粗词：B 不该亮，点下去应该是整段加粗
    const line = "前 **加粗** 后";
    expect(coveredSpan(stateOf(line, 0, line.length), 0, line.length, bold)).toBeNull();
  });

  it("整段后面带个空格仍算选中了这一段", () => {
    expect(coveredSpan(stateOf(doc, 0, 9), 0, 9, bold)).not.toBeNull();
  });

  it("去掉同类标记只留文字，转义的星号保留", () => {
    expect(stripMarks("**加粗**文字", bold)).toBe("加粗文字");
    expect(stripMarks("**加\\*粗**", bold)).toBe("加\\*粗");
  });
});
