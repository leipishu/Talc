import { describe, expect, it } from "vitest";
import { splitCloseTargets } from "./closeAsk";

describe("splitCloseTargets", () => {
  const tabs = [
    { id: "a", dirty: false },
    { id: "b", dirty: true },
    { id: "c", dirty: true },
  ];

  it("干净的立即关闭，脏的进入确认", () => {
    expect(splitCloseTargets(tabs, ["a", "b", "c"])).toEqual({
      closeNow: ["a"],
      confirm: ["b", "c"],
    });
  });

  it("不存在 / 重复的 id 被忽略，保持请求顺序", () => {
    expect(splitCloseTargets(tabs, ["c", "ghost", "a", "c"])).toEqual({
      closeNow: ["a"],
      confirm: ["c"],
    });
  });

  it("全干净时无需确认", () => {
    expect(splitCloseTargets(tabs, ["a"])).toEqual({ closeNow: ["a"], confirm: [] });
  });
});
