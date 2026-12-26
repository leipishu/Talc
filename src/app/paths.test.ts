import { describe, expect, it } from "vitest";
import { pathKey, samePath } from "./paths";

describe("pathKey / samePath", () => {
  it("Windows 路径忽略分隔符风格与大小写", () => {
    expect(samePath("D://Blog//Posts//A.md", "d:/blog/posts/a.md")).toBe(true);
    expect(samePath("D:/Blog/A.md", "D://Blog//A.md")).toBe(true);
    expect(samePath("\\\\Server\\Share\\A.md", "//server/share/a.md")).toBe(true);
    expect(pathKey("D://Blog//A.md")).toBe("d:/blog/a.md");
  });

  it("Windows 上不同文件仍不相等", () => {
    expect(samePath("D:/Blog/A.md", "D:/Blog/B.md")).toBe(false);
    expect(samePath("D:/Blog/A.md", "E:/Blog/A.md")).toBe(false);
  });

  it("POSIX 路径大小写敏感，只统一分隔符", () => {
    expect(samePath("/home/me/A.md", "/home/me/a.md")).toBe(false);
    expect(samePath("/home/me/A.md", "/home/me/A.md")).toBe(true);
    expect(pathKey("/home/me/A.md")).toBe("/home/me/A.md");
  });

  it("空路径不算同一个文件", () => {
    expect(samePath(null, "D:/a.md")).toBe(false);
    expect(samePath("D:/a.md", null)).toBe(false);
    expect(samePath("", "")).toBe(false);
  });
});
