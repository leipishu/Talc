import { describe, expect, it } from "vitest";
import { findTokenRange, makeUploadToken, shouldFallbackToBase64 } from "./attachmentPlan";

describe("makeUploadToken", () => {
  it("用不可见分隔符包裹且带唯一随机串", () => {
    const a = makeUploadToken();
    const b = makeUploadToken();
    expect(a.startsWith("\u2063talc-upload-")).toBe(true);
    expect(a.endsWith("\u2063")).toBe(true);
    expect(a).not.toBe(b);
    expect(makeUploadToken("x")).toBe("\u2063talc-upload-x\u2063");
  });
});

describe("findTokenRange", () => {
  it("能在并发编辑后的正文里定位占位符", () => {
    const token = makeUploadToken("abc");
    const doc = `前缀${token}后缀`;
    expect(findTokenRange(doc, token)).toEqual({ from: 2, to: 2 + token.length });
  });

  it("占位符已被删除时返回 null", () => {
    expect(findTokenRange("没有占位符", makeUploadToken("abc"))).toBeNull();
  });
});

describe("shouldFallbackToBase64", () => {
  it("旧壳缺命令或运行时拒绝原始载荷时回退", () => {
    expect(shouldFallbackToBase64("Command save_attachment_raw not found")).toBe(true);
    expect(shouldFallbackToBase64(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("业务错误不回退，避免重复写盘", () => {
    expect(shouldFallbackToBase64({ code: "file.unwritable", detail: "disk full" })).toBe(false);
    expect(shouldFallbackToBase64(new Error("disk full"))).toBe(false);
  });
});
