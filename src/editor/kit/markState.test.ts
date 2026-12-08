import { describe, expect, it } from "vitest";
import { isWrapped } from "./markState";

const bold = { before: "**", after: "**" };
const italic = { before: "*", after: "*" };
const code = { before: "`", after: "`" };
const wiki = { before: "[[", after: "]]" };

describe("isWrapped", () => {
  it("认出被同一对标记包住的选区", () => {
    const doc = "**粗体**";
    expect(isWrapped(doc, 2, 4, bold)).toBe(true);
  });

  it("只包一侧不算", () => {
    expect(isWrapped("**粗体", 2, 4, bold)).toBe(false);
    expect(isWrapped("粗体**", 0, 2, bold)).toBe(false);
  });

  it("空选区不算", () => {
    expect(isWrapped("**粗体**", 2, 2, bold)).toBe(false);
  });

  it("粗体里的星号不会被当成斜体", () => {
    const doc = "**粗体**";
    expect(isWrapped(doc, 2, 4, italic)).toBe(false);
  });

  it("双链与行内代码各认各的", () => {
    expect(isWrapped("[[标题]]", 2, 4, wiki)).toBe(true);
    expect(isWrapped("[[标题]]", 2, 4, code)).toBe(false);
    expect(isWrapped("`x`", 1, 2, code)).toBe(true);
  });

  it("越界的偏移不炸", () => {
    expect(isWrapped("ab", 0, 2, bold)).toBe(false);
  });
});
