import { describe, expect, it } from "vitest";
import { paletteKey } from "./keys";

describe("paletteKey", () => {
  it("拼音选词时的回车/方向键/Esc 全部交还输入法", () => {
    expect(paletteKey({ key: "Enter", isComposing: true })).toEqual({ action: null });
    expect(paletteKey({ key: "ArrowDown", isComposing: true })).toEqual({ action: null });
    expect(paletteKey({ key: "ArrowUp", keyCode: 229 })).toEqual({ action: null });
    expect(paletteKey({ key: "Escape", isComposing: true })).toEqual({ action: null });
  });

  it("组合结束后正常映射键盘动作", () => {
    expect(paletteKey({ key: "Escape" })).toEqual({ action: "escape" });
    expect(paletteKey({ key: "ArrowDown" })).toEqual({ action: "down" });
    expect(paletteKey({ key: "ArrowUp" })).toEqual({ action: "up" });
    expect(paletteKey({ key: "Enter" })).toEqual({ action: "run", split: false });
    expect(paletteKey({ key: "Enter", shiftKey: true, ctrlKey: true })).toEqual({
      action: "run",
      split: true,
    });
    expect(paletteKey({ key: "a" })).toEqual({ action: null });
  });
});
