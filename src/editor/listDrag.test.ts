import { describe, expect, it } from "vitest";
import { movePlan } from "./listDrag";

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
