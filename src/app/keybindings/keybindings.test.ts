import { describe, expect, it } from "vitest";
import { COMMANDS } from "./catalog";
import { comboFromEvent, displayCombos, normalizeCombo } from "./format";

function keyEvent(init: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    code: "",
    key: "",
    ...init,
  } as KeyboardEvent;
}

describe("normalizeCombo", () => {
  it("统一修饰键顺序与字母大小写", () => {
    expect(normalizeCombo("shift+ctrl+f")).toBe("Ctrl+Shift+F");
    expect(normalizeCombo("cmd+alt+arrowleft")).toBe("Ctrl+Alt+Left");
  });

  it("保留标点与功能键", () => {
    expect(normalizeCombo("Ctrl+\\")).toBe("Ctrl+\\");
    expect(normalizeCombo("Ctrl+,")).toBe("Ctrl+,");
    expect(normalizeCombo("f11")).toBe("F11");
  });

  it("拒绝缺少修饰键或纯修饰键的组合", () => {
    expect(normalizeCombo("a")).toBeNull();
    expect(normalizeCombo("Ctrl+Shift")).toBeNull();
    expect(normalizeCombo("Ctrl+A+B")).toBeNull();
  });
});

describe("comboFromEvent", () => {
  it("按物理键位解析，Shift 不改变标点", () => {
    expect(
      comboFromEvent(keyEvent({ ctrlKey: true, shiftKey: true, code: "Backslash", key: "|" })),
    ).toBe("Ctrl+Shift+\\");
    expect(
      comboFromEvent(keyEvent({ ctrlKey: true, shiftKey: true, code: "KeyF", key: "F" })),
    ).toBe("Ctrl+Shift+F");
  });

  it("功能键可无修饰触发，普通输入不产生组合", () => {
    expect(comboFromEvent(keyEvent({ key: "F11", code: "F11" }))).toBe("F11");
    expect(comboFromEvent(keyEvent({ code: "KeyA", key: "a" }))).toBeNull();
    expect(comboFromEvent(keyEvent({ ctrlKey: true, repeat: true, code: "KeyS" }))).toBeNull();
  });
});

describe("默认快捷键表", () => {
  it("每条默认组合都合法", () => {
    for (const command of COMMANDS) {
      expect(command.defaults.length).toBeGreaterThan(0);
      for (const combo of command.defaults) expect(normalizeCombo(combo)).toBe(combo);
    }
  });

  it("模式有交集的命令之间不冲突", () => {
    const all = ["blog", "notes", "simple"];
    const seen = new Map<string, (typeof COMMANDS)[number]>();
    for (const command of COMMANDS) {
      const modes = command.modes ?? all;
      for (const combo of command.defaults) {
        const previous = seen.get(combo);
        if (previous) {
          const other = previous.modes ?? all;
          const overlap = modes.some((mode) => other.includes(mode));
          expect(overlap, `${command.id} 与 ${previous.id} 都占用 ${combo}`).toBe(false);
        }
        seen.set(combo, command);
      }
    }
  });

  it("空绑定展示为占位符", () => {
    expect(displayCombos([])).toBe("—");
    expect(displayCombos(["Ctrl+K", "Ctrl+P"])).toBe("Ctrl+K / Ctrl+P");
  });
});
