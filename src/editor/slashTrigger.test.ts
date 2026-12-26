import { describe, expect, it } from "vitest";
import { SLASH_VALID_FOR, isSlashPrefix } from "./slashTrigger";

describe("SLASH_VALID_FOR", () => {
  it("匹配斜杠之后的过滤串（不含前导 /）", () => {
    expect(SLASH_VALID_FOR.test("")).toBe(true);
    expect(SLASH_VALID_FOR.test("h2")).toBe(true);
    expect(SLASH_VALID_FOR.test("标题")).toBe(true);
    expect(SLASH_VALID_FOR.test("/")).toBe(false);
    expect(SLASH_VALID_FOR.test("a b")).toBe(false);
  });
});

describe("isSlashPrefix", () => {
  it("行首、缩进与引用/列表/任务前缀内允许触发", () => {
    expect(isSlashPrefix("")).toBe(true);
    expect(isSlashPrefix("  ")).toBe(true);
    expect(isSlashPrefix("- ")).toBe(true);
    expect(isSlashPrefix("* ")).toBe(true);
    expect(isSlashPrefix("+ ")).toBe(true);
    expect(isSlashPrefix("1. ")).toBe(true);
    expect(isSlashPrefix("12. ")).toBe(true);
    expect(isSlashPrefix("- [ ] ")).toBe(true);
    expect(isSlashPrefix("- [x] ")).toBe(true);
    expect(isSlashPrefix("> ")).toBe(true);
    expect(isSlashPrefix("> - ")).toBe(true);
    expect(isSlashPrefix("  - ")).toBe(true);
    expect(isSlashPrefix("- - ")).toBe(true);
  });

  it("正文、路径、非法前缀不触发", () => {
    expect(isSlashPrefix("hello ")).toBe(false);
    expect(isSlashPrefix("和/")).toBe(false);
    expect(isSlashPrefix("a")).toBe(false);
    expect(isSlashPrefix("-a ")).toBe(false);
    expect(isSlashPrefix("1.5 ")).toBe(false);
    expect(isSlashPrefix("http://")).toBe(false);
    expect(isSlashPrefix("text - ")).toBe(false);
  });
});
