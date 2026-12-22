import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { relaxedEmphasis } from "../doc/markdownEmphasis";
import { toggleKind } from "./format";
import { activeFormats } from "./kit/activeFormats";
import { linkSpan } from "./kit/linkSpan";
import { markStats, planRewrite } from "./kit/inlineMark";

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

/** 行内格式要靠语法树认节点，所以测试状态得挂 markdown 解析器。 */
function stateOf(doc: string, from: number, to = from) {
  return EditorState.create({
    doc,
    selection: { anchor: from, head: to },
    extensions: [markdown()],
  });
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
    expect(activeFormats(stateOf("**加粗文字很多**", 4, 6)).has("bold")).toBe(true);
    expect(activeFormats(stateOf("**加粗文字很多**", 2, 4)).has("bold")).toBe(true);
    expect(activeFormats(stateOf("**加粗文字很多**", 6, 8)).has("bold")).toBe(true);
  });

  it("选中整段（含两侧星号）也算加粗，点下去是取消", () => {
    expect(activeFormats(stateOf("**加粗文字** 普通", 0, 8)).has("bold")).toBe(true);
  });

  it("只有一部分带格式时不亮（点下去是整体加上）", () => {
    expect(activeFormats(stateOf("**加粗文字** 普通", 4, 10)).has("bold")).toBe(false);
    expect(activeFormats(stateOf("前 **加粗** 后", 0, 9)).has("bold")).toBe(false);
  });
});

describe("markStats", () => {
  const doc = "**加粗文字** 普通";

  it("全带 / 部分带 / 都不带", () => {
    expect(markStats(stateOf(doc, 2, 6), 2, 6, "bold")).toBe("all");
    expect(markStats(stateOf(doc, 4, 10), 4, 10, "bold")).toBe("some");
    expect(markStats(stateOf(doc, 4, 9), 4, 9, "bold")).toBe("all");
    expect(markStats(stateOf(doc, 9, 11), 9, 11, "bold")).toBe("none");
  });

  it("只选中标记符号时没有可判定的字符", () => {
    expect(markStats(stateOf(doc, 0, 2), 0, 2, "bold")).toBe("none");
  });

  it("空选区不算", () => {
    expect(markStats(stateOf(doc, 3), 3, 3, "bold")).toBe("none");
  });
});

describe("planRewrite", () => {
  /** 整行重写的计划：取第一条变更的插入文本，就是重写后的那一行。 */
  function rewritten(doc: string, from: number, to: number, target: boolean): string | null {
    const plan = planRewrite(stateOf(doc, from, to), from, to, "bold", target);
    return plan ? (plan.changes[0]?.insert ?? null) : null;
  }

  it("取消尾部：左侧保留加粗，右侧还原成正文", () => {
    expect(rewritten("**标识动效** 后文", 4, 6, false)).toBe("**标识**动效 后文");
  });

  it("取消头部：右侧保留加粗，开标记跟着挪", () => {
    expect(rewritten("**标识动效** 后文", 2, 4, false)).toBe("标识**动效** 后文");
  });

  it("取消中间：两侧各留一段，标记成对不落单", () => {
    expect(rewritten("**标识动效** 后文", 3, 5, false)).toBe("**标**识动**效** 后文");
  });

  it("取消整段（含两侧符号）：只留文字", () => {
    expect(rewritten("**标识动效** 后文", 0, 8, false)).toBe("标识动效 后文");
  });

  it("部分带格式时整体加上：与已有那段合并成一段", () => {
    expect(rewritten("**标识动效** 后文", 4, 10, true)).toBe("**标识动效 后**文");
  });

  it("本来就是目标状态时不产生变更", () => {
    expect(rewritten("**标识动效** 后文", 2, 6, true)).toBeNull();
    expect(rewritten("普通文字", 0, 4, false)).toBeNull();
  });

  it("跨行选区逐行重写", () => {
    const doc = "**甲**\n**乙**";
    const plan = planRewrite(stateOf(doc, 0, doc.length), 0, doc.length, "bold", false);
    expect(plan?.changes.map((item) => item.insert)).toEqual(["甲", "乙"]);
  });

  it("重写后的选区仍盖住同一段文字", () => {
    const doc = "**标识动效** 后文";
    const plan = planRewrite(stateOf(doc, 4, 6), 4, 6, "bold", false);
    const text = plan?.changes[0]?.insert ?? "";
    expect(text.slice(plan?.selection.anchor, plan?.selection.head)).toBe("动效");
  });
});

describe("linkSpan", () => {
  it("markdown 链接：节点、文字、URL 三段各自归位", () => {
    const doc = "看 [雷劈树](https://example.com) 结尾";
    const span = linkSpan(stateOf(doc, 4, 6), 4, 6);
    expect(span?.kind).toBe("md");
    expect(doc.slice(span?.labelFrom, span?.labelTo)).toBe("雷劈树");
    expect(doc.slice(span?.targetFrom, span?.targetTo)).toBe("https://example.com");
    expect(doc.slice(span?.from, span?.to)).toBe("[雷劈树](https://example.com)");
  });

  it("双链：别名取显示的那一半，目标取 `|` 之前", () => {
    const doc = "参考 [[项目/设计|设计稿]] 结尾";
    const span = linkSpan(stateOf(doc, 5), 5, 5);
    expect(span?.kind).toBe("wiki");
    expect(doc.slice(span?.labelFrom, span?.labelTo)).toBe("设计稿");
    expect(doc.slice(span?.targetFrom, span?.targetTo)).toBe("项目/设计");
  });

  it("光标不在链接里时返回 null", () => {
    expect(linkSpan(stateOf("看 [文字](https://x) 结尾", 1), 1, 1)).toBeNull();
  });
});

describe("中文标点强调的反复切换", () => {
  it("切换多次不叠加标记、不重复文本", () => {
    const doc = "**《生化危机》**里的保护伞**唯一**";
    let cur = EditorState.create({
      doc,
      selection: { anchor: 2, head: 7 },
      extensions: [markdown({ base: markdownLanguage, extensions: [relaxedEmphasis] })],
    });
    let from = 2;
    let to = 7;
    for (let i = 0; i < 6; i += 1) {
      const target = markStats(cur, from, to, "bold") !== "all";
      const plan = planRewrite(cur, from, to, "bold", target);
      if (!plan) throw new Error("expected rewrite plan");
      cur = cur.update({ changes: plan.changes }).state;
      from = plan.selection.anchor;
      to = plan.selection.head;
    }
    expect(cur.doc.toString()).toBe(doc);
  });

  it("选区首尾空白不包进斜体标记", () => {
    const doc = "《生化危机》 ";
    let cur = EditorState.create({
      doc,
      selection: { anchor: 0, head: doc.length },
      extensions: [markdown({ base: markdownLanguage, extensions: [relaxedEmphasis] })],
    });
    const plan = planRewrite(cur, 0, doc.length, "italic", true);
    if (!plan) throw new Error("expected rewrite plan");
    cur = cur.update({ changes: plan.changes }).state;
    expect(cur.doc.toString()).toBe("*《生化危机》* ");
    const back = planRewrite(cur, plan.selection.anchor, plan.selection.head, "italic", false);
    if (!back) throw new Error("expected rewrite plan");
    cur = cur.update({ changes: back.changes }).state;
    expect(cur.doc.toString()).toBe(doc);
  });
});
