import { describe, expect, it } from "vitest";
import { blockOf, headingOf, sectionOf } from "./section";

/** 嵌入的切片：`![[笔记#小节]]` 与 `![[笔记#^块]]` 到底切出哪几行。
 *  切错了就是"点开嵌入看到别人的正文"，所以按行为逐条钉住。 */

const NOTE = [
  "# 设计",
  "",
  "开头一段。",
  "",
  "## 约束",
  "",
  "1. 最多四个叶子。",
  "2. 切标签不重建编辑器。",
  "",
  "### 补充",
  "",
  "只影响分屏。",
  "",
  "## 落地",
  "",
  "先做布局树。",
].join("\n");

describe("headingOf", () => {
  it("认 1–6 级标题，行尾的 # 去掉", () => {
    expect(headingOf("## 约束 ##")).toEqual({ level: 2, text: "约束" });
    expect(headingOf("#没有空格")).toBeNull();
    expect(headingOf("正文")).toBeNull();
  });
});

describe("sectionOf", () => {
  it("从这一节吃到下一个同级标题之前（子标题跟着走）", () => {
    const text = sectionOf(NOTE, "约束");
    expect(text).toContain("最多四个叶子");
    expect(text).toContain("### 补充");
    expect(text).not.toContain("先做布局树");
  });

  it("最后一节吃到文末", () => {
    expect(sectionOf(NOTE, "落地")).toBe("## 落地\n\n先做布局树。");
  });

  it("`一级#二级` 只认最细的那一级", () => {
    expect(sectionOf(NOTE, "设计#补充")).toBe("### 补充\n\n只影响分屏。");
  });

  it("没有这一节返回 null，空小节只留标题", () => {
    expect(sectionOf(NOTE, "不存在")).toBeNull();
    expect(sectionOf("# 空\n\n# 另一节", "空")).toBe("# 空");
  });
});

describe("blockOf", () => {
  it("取块标识所在的那一段，标识本身不出现", () => {
    const body = "第一段。\n\n要嵌的段落。 ^abc123\n\n第三段。";
    expect(blockOf(body, "abc123")).toBe("要嵌的段落。");
  });

  it("列表会把相邻条目一起带进来", () => {
    const body = "## 清单\n\n- 甲\n- 乙 ^list1\n- 丙\n\n尾巴";
    expect(blockOf(body, "list1")).toBe("- 甲\n- 乙\n- 丙");
  });

  it("找不到返回 null", () => {
    expect(blockOf("一段话", "nope")).toBeNull();
  });
});
