import { describe, expect, it } from "vitest";
import { retargetTabs } from "./retarget";

describe("retargetTabs", () => {
  it("大小写与斜杠风格不同的同一文件全部改到新路径", () => {
    const tabs = [
      { id: "a", path: "D://Blog//Old.md" },
      { id: "b", path: "d:/blog/old.md" },
      { id: "c", path: "D:/Blog/Other.md" },
    ];
    const next = retargetTabs(tabs, "D:/Blog/Old.md", "D:/Blog/New.md");
    expect(next.map((tab) => tab.path)).toEqual([
      "D:/Blog/New.md",
      "D:/Blog/New.md",
      "D:/Blog/Other.md",
    ]);
    // 未命中的标签保持原引用
    expect(next[2]).toBe(tabs[2]);
  });

  it("删除（to 为 null）清空匹配标签的路径", () => {
    const tabs = [{ id: "a", path: "D:/Blog/A.md" }];
    expect(retargetTabs(tabs, "d:/blog/a.md", null)[0]?.path).toBeNull();
  });

  it("没有命中时返回原元素引用，调用方据此跳过写回", () => {
    const tabs = [{ id: "a", path: "D:/Blog/A.md" }];
    const next = retargetTabs(tabs, "D:/Blog/B.md", "D:/Blog/C.md");
    expect(next[0]).toBe(tabs[0]);
  });
});
