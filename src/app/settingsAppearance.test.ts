import { describe, expect, it } from "vitest";
import { sanitizeAppearance } from "./settingsAppearance";

describe("appearance sanitize", () => {
  it("把旧色板映射到新色板，不把旧偏好丢回默认绿", () => {
    expect(sanitizeAppearance({ accent: "blue" }).accent).toBe("mist");
    expect(sanitizeAppearance({ accent: "violet" }).accent).toBe("iris");
    expect(sanitizeAppearance({ accent: "talc" }).accent).toBe("sage");
    expect(sanitizeAppearance({ accent: "teal" }).accent).toBe("teal");
  });

  it("坏值逐字段收敛，不影响同组其他字段", () => {
    const result = sanitizeAppearance({
      accent: "unknown",
      accentMode: "custom",
      accentCustom: "red; background: black",
      theme: "dark",
      uiScale: "xl",
      radius: "l",
    });
    expect(result.accent).toBe("sage");
    expect(result.accentCustom).toBe("#5e7a66");
    expect(result.accentMode).toBe("custom");
    expect(result.theme).toBe("dark");
    expect(result.radius).toBe("l");
    expect(result.uiScale).toBe("m");
  });

  it("字体只保留字体族字符，空串代表恢复默认", () => {
    const result = sanitizeAppearance({
      fonts: { ui: '"PingFang SC", system-ui; color: red', code: "bad\\family" },
    });
    expect(result.fonts.ui).toBe('"PingFang SC", system-ui color red');
    expect(result.fonts.code).toBe("badfamily");
    expect(sanitizeAppearance({}).fonts.ui).toBe("");
  });
});

describe("background sanitize", () => {
  it("背景只接受本应用写出的 base64 图，并夹住模糊、可见度与组件不透明度", () => {
    const data = "data:image/jpeg;base64,AAAA";
    const result = sanitizeAppearance({
      background: { data, blur: 99, visibility: 3, componentOpacity: -1, transparent: "yes" },
    });
    expect(result.background).toEqual({
      data,
      blur: 40,
      visibility: 1,
      componentOpacity: 0,
      transparent: false,
    });
    expect(
      sanitizeAppearance({ background: { data: "javascript:alert(1)" } }).background.data,
    ).toBe("");
  });

  it("旧版 opacity 迁移为背景可见度，透明背景可单独开启", () => {
    const migrated = sanitizeAppearance({ background: { opacity: 0.4 } });
    expect(migrated.background.visibility).toBe(0.4);
    const transparent = sanitizeAppearance({ background: { transparent: true } });
    expect(transparent.background.transparent).toBe(true);
  });

  it("默认背景有可用的模糊、可见度与组件不透明度", () => {
    const result = sanitizeAppearance({});
    expect(result.background.data).toBe("");
    expect(result.background.blur).toBe(6);
    expect(result.background.visibility).toBe(0.85);
    expect(result.background.componentOpacity).toBe(0.75);
    expect(result.background.transparent).toBe(false);
    expect(result.accent).toBe("sage");
  });
});
