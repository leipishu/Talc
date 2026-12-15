import { describe, expect, it } from "vitest";
import { Text } from "@codemirror/state";
import {
  indentFor,
  indentLevel,
  indentUnit,
  movePlan,
  orderedBlock,
  reindent,
  renumberBlock,
} from "./listOrder";

/** 拖拽排序的落点计算：搬 [from, to) 到 at。位置都是原文档坐标。 */
describe("movePlan", () => {
  it("往后搬：末尾的换行一起吃进来，光标落在搬完后的起点", () => {
    // "- 甲\n- 乙\n" 里把 [0,3) 搬到 7（乙之后）：前面那 4 个字符没了，起点落到 3
    expect(movePlan(0, 3, 7, 10)).toEqual({ cut: 4, newline: true, anchor: 3 });
  });

  it("往前搬：插在前面，光标就是落点", () => {
    // 把 [8,11) 搬到 4（甲之前）
    expect(movePlan(8, 11, 4, 14)).toEqual({ cut: 12, newline: true, anchor: 4 });
  });

  it("文档最后一行没有换行可吃，只搬正文", () => {
    expect(movePlan(6, 10, 0, 10)).toEqual({ cut: 10, newline: false, anchor: 0 });
  });

  it("落点在自己这一段里等于原地不动", () => {
    expect(movePlan(0, 3, 0, 10)).toBeNull();
    expect(movePlan(0, 3, 4, 10)).toBeNull();
    expect(movePlan(0, 3, 2, 10)).toBeNull();
  });

  it("紧贴下一段时算原地（换行把两段分开，搬过去看不出变化）", () => {
    expect(movePlan(0, 3, 4, 10)).toBeNull();
  });
});

const doc = (text: string): Text => Text.of(text.split("\n"));

describe("reindent", () => {
  it("整段加缩进时子列表跟着平移", () => {
    expect(reindent("- 甲\n  - 甲一\n- 乙", "", "  ")).toBe("  - 甲\n    - 甲一\n  - 乙");
  });

  it("取消一级缩进保留更深层的相对关系", () => {
    expect(reindent("  - 甲\n    - 甲一", "  ", "")).toBe("- 甲\n  - 甲一");
  });

  it("空行原样保留", () => {
    expect(reindent("- 甲\n\n- 乙", "", "  ")).toBe("  - 甲\n\n  - 乙");
  });

  it("无序 / 有序的缩进单位不同", () => {
    expect(indentUnit("BulletList")).toBe("  ");
    expect(indentUnit("OrderedList")).toBe("   ");
    expect(indentFor(2, indentUnit("BulletList"))).toBe("    ");
    expect(indentLevel("    ", "  ")).toBe(2);
  });
});

/** 有序列表的块：同缩进的连续条目，子内容算在块里但不占号。 */
describe("orderedBlock", () => {
  it("同一段列表是一块", () => {
    expect(orderedBlock(doc("1. 甲\n2. 乙\n3. 丙"), 0)).toEqual({
      first: 1,
      last: 3,
      indent: "",
    });
  });

  it("子列表跟着上一块走，但自己也是一块", () => {
    const text = doc("1. 甲\n   1. 甲一\n2. 乙");
    expect(orderedBlock(text, 0)).toEqual({ first: 1, last: 3, indent: "" });
    expect(orderedBlock(text, text.line(2).from)).toEqual({ first: 2, last: 2, indent: "   " });
  });

  it("空行把列表断开", () => {
    expect(orderedBlock(doc("1. 甲\n\n2. 乙"), 0)).toEqual({ first: 1, last: 1, indent: "" });
  });

  it("不是有序条目就没有块", () => {
    expect(orderedBlock(doc("- 甲\n- 乙"), 0)).toBeNull();
  });
});

/** 重排：只换数字，缩进、分隔符、子列表都不动。 */
describe("renumberBlock", () => {
  it("编号跟着位置走，从起始号开始", () => {
    const text = doc("3. 甲\n1. 乙\n9. 丙");
    // 首条本来就是 3，从 3 起排：3 不动，后两条改成 4、5
    expect(renumberBlock(text, { first: 1, last: 3, indent: "" }, 3)).toEqual([
      { from: 5, to: 6, insert: "4" },
      { from: 10, to: 11, insert: "5" },
    ]);
  });

  it("本来就对的行不出改动", () => {
    const text = doc("1. 甲\n2. 乙");
    expect(renumberBlock(text, { first: 1, last: 2, indent: "" }, 1)).toEqual([]);
  });

  it("块里的子列表条目不被改写", () => {
    const text = doc("5. 甲\n   9. 甲一\n7. 乙");
    expect(renumberBlock(text, { first: 1, last: 3, indent: "" }, 1)).toEqual([
      { from: 0, to: 1, insert: "1" },
      { from: 14, to: 15, insert: "2" },
    ]);
  });

  it("两位数的编号也整段替换", () => {
    const text = doc("10. 甲\n11. 乙");
    expect(renumberBlock(text, { first: 1, last: 2, indent: "" }, 1)).toEqual([
      { from: 0, to: 2, insert: "1" },
      { from: 6, to: 8, insert: "2" },
    ]);
  });
});
