import { describe, expect, it } from "vitest";
import { embedKeyOf, isFolded, toggleFolded } from "./embedFold";

/** 折叠的键必须区分"哪一篇的哪一节"：同一篇的整篇与某一节、不同宿主文档里的
 *  同一条语法，都该各折各的。键错了就会出现"折一张卡，别处跟着塌"。 */
describe("embedKeyOf", () => {
  it("同一篇的不同小节互相独立", () => {
    const a = embedKeyOf("A.md", "设计", "约束", null);
    const b = embedKeyOf("A.md", "设计", "落地", null);
    expect(a).not.toBe(b);
  });

  it("整篇、小节、块三种写法互不相撞", () => {
    const whole = embedKeyOf("A.md", "设计", null, null);
    const section = embedKeyOf("A.md", "设计", "约束", null);
    const block = embedKeyOf("A.md", "设计", null, "abc123");
    expect(new Set([whole, section, block]).size).toBe(3);
  });

  it("换一篇宿主文档就是另一张卡", () => {
    expect(embedKeyOf("A.md", "设计", null, null)).not.toBe(embedKeyOf("B.md", "设计", null, null));
  });
});

describe("toggleFolded", () => {
  it("来回切换并记住状态", () => {
    const key = embedKeyOf("test.md", "笔记", null, null);
    expect(isFolded(key)).toBe(false);
    expect(toggleFolded(key)).toBe(true);
    expect(isFolded(key)).toBe(true);
    expect(toggleFolded(key)).toBe(false);
    expect(isFolded(key)).toBe(false);
  });
});
