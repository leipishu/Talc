import { describe, expect, it } from "vitest";
import {
  canApplyHydratedText,
  lastmodSpliceFor,
  minimalSplice,
  savedSessionFields,
  savedTabFields,
} from "./saveBack";

describe("savedTabFields", () => {
  it("写盘期间没有新输入时正文与 saved 对齐、清掉脏标记", () => {
    const written = { path: "D:/a.md", text: "hello" };
    expect(savedTabFields({ text: "hello", saved: "" }, written)).toEqual({
      path: "D:/a.md",
      text: "hello",
      saved: "hello",
      dirty: false,
      external: false,
    });
  });

  it("写盘期间又敲了字时保留新正文并继续标脏", () => {
    const written = { path: "D:/a.md", text: "hello" };
    const result = savedTabFields({ text: "hello world", saved: "old" }, written);
    expect(result.text).toBe("hello world");
    expect(result.saved).toBe("hello");
    expect(result.dirty).toBe(true);
  });

  it("lastmod 与正文比对：撤销回已保存文本时恢复干净", () => {
    expect(savedTabFields({ text: "a", saved: "b" }, { path: "p", text: "a" }).dirty).toBe(false);
  });

  it("会话投影不回写 text", () => {
    const fields = savedSessionFields({ path: "D:/a.md", text: "new" });
    expect(fields).toEqual({ docPath: "D:/a.md", saved: "new", external: false });
    expect("text" in fields).toBe(false);
  });
});

describe("minimalSplice / lastmodSpliceFor", () => {
  it("相同文本返回 null", () => {
    expect(minimalSplice("abc", "abc")).toBeNull();
  });

  it("只切中间变化的区间", () => {
    const base = "---\nlastmod: 2026-01-01\n---\n正文\n";
    const next = "---\nlastmod: 2026-12-26\n---\n正文\n";
    const edit = minimalSplice(base, next);
    expect(edit).not.toBeNull();
    const applied = base.slice(0, edit?.from) + edit?.insert + base.slice(edit?.to);
    expect(applied).toBe(next);
  });

  it("窗格切走或正文已被并发修改时拒绝回填 lastmod", () => {
    const base = "lastmod: 1\nbody";
    const written = "lastmod: 2\nbody";
    expect(
      lastmodSpliceFor({
        viewText: base,
        base,
        written,
        currentTabId: "t1",
        savedTabId: "t1",
      }),
    ).not.toBeNull();
    expect(
      lastmodSpliceFor({
        viewText: base,
        base,
        written,
        currentTabId: "t2",
        savedTabId: "t1",
      }),
    ).toBeNull();
    expect(
      lastmodSpliceFor({
        viewText: `${base}typed`,
        base,
        written,
        currentTabId: "t1",
        savedTabId: "t1",
      }),
    ).toBeNull();
  });
});

describe("canApplyHydratedText", () => {
  it("只有仍是 stale 且未脏的标签允许被补读覆盖", () => {
    expect(canApplyHydratedText({ stale: true, dirty: false })).toBe(true);
    expect(canApplyHydratedText({ stale: false, dirty: false })).toBe(false);
    expect(canApplyHydratedText({ stale: true, dirty: true })).toBe(false);
    expect(canApplyHydratedText(null)).toBe(false);
  });
});
