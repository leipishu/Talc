import { describe, expect, it } from "vitest";
import { DEFAULT_ENCODING, encodingOf, forgetEncoding, rememberEncoding } from "./encoding";

describe("encoding", () => {
  it("未记录的路径默认 UTF-8", () => {
    expect(encodingOf("D:/notes/unknown.md")).toBe(DEFAULT_ENCODING);
  });

  it("记住并还原原始编码，空值退回 UTF-8", () => {
    rememberEncoding("D:/notes/gbk.md", "gb18030");
    rememberEncoding("D:/notes/bom.md", "utf-8-bom");
    rememberEncoding("D:/notes/empty.md", "");
    expect(encodingOf("D:/notes/gbk.md")).toBe("gb18030");
    expect(encodingOf("D:/notes/bom.md")).toBe("utf-8-bom");
    expect(encodingOf("D:/notes/empty.md")).toBe("utf-8");
  });

  it("忘记后回到默认编码", () => {
    rememberEncoding("D:/notes/u16.md", "utf-16le");
    forgetEncoding("D:/notes/u16.md");
    expect(encodingOf("D:/notes/u16.md")).toBe("utf-8");
  });
});
