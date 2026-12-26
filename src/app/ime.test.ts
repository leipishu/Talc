import { describe, expect, it } from "vitest";
import { isEnterCommit, isImeKey } from "./ime";

describe("isImeKey", () => {
  it("组合态进行中（isComposing）时拦截", () => {
    expect(isImeKey({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isImeKey({ isComposing: true, keyCode: 27 })).toBe(true);
    expect(isImeKey({ isComposing: true, keyCode: 38 })).toBe(true);
  });

  it("部分输入法只发 keyCode 229 时同样拦截", () => {
    expect(isImeKey({ isComposing: false, keyCode: 229 })).toBe(true);
  });

  it("正常按键放行", () => {
    expect(isImeKey({ isComposing: false, keyCode: 13 })).toBe(false);
    expect(isImeKey({ isComposing: false, keyCode: 27 })).toBe(false);
  });
});

describe("isEnterCommit", () => {
  it("组合态的回车不算提交，正常回车才算", () => {
    expect(isEnterCommit({ key: "Enter", isComposing: true, keyCode: 13 })).toBe(false);
    expect(isEnterCommit({ key: "Enter", isComposing: false, keyCode: 229 })).toBe(false);
    expect(isEnterCommit({ key: "Enter", isComposing: false, keyCode: 13 })).toBe(true);
    expect(isEnterCommit({ key: "Escape", isComposing: false, keyCode: 27 })).toBe(false);
  });
});
