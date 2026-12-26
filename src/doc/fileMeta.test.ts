import { describe, expect, it } from "vitest";
import { encodingOf, rememberEncoding } from "./encoding";
import { eolOf, rememberEol } from "./eol";
import { migrateFileMeta } from "./fileMeta";

describe("migrateFileMeta", () => {
  it("改名后换行风格与原始编码跟随新路径", () => {
    rememberEol("D:/blog/old.md", "\r\n");
    rememberEncoding("D:/blog/old.md", "utf-16le");

    migrateFileMeta("D:/blog/old.md", "D:/blog/new.md");

    expect(eolOf("D:/blog/new.md")).toBe("\r\n");
    expect(encodingOf("D:/blog/new.md")).toBe("utf-16le");
    // 旧路径回到默认值，避免同名的后续文件继承旧记录
    expect(eolOf("D:/blog/old.md")).toBe("\n");
    expect(encodingOf("D:/blog/old.md")).toBe("utf-8");
  });

  it("默认 LF / UTF-8 迁移后仍为默认值", () => {
    migrateFileMeta("D:/blog/plain.md", "D:/blog/plain2.md");
    expect(eolOf("D:/blog/plain2.md")).toBe("\n");
    expect(encodingOf("D:/blog/plain2.md")).toBe("utf-8");
  });
});
