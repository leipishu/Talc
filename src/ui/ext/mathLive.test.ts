import { describe, expect, it } from "vitest";
import { stripPlaceholders } from "./mathLive";

describe("stripPlaceholders", () => {
  it("去掉空槽占位，保留已填内容", () => {
    expect(stripPlaceholders("\\frac{12}{\\placeholder{}}")).toBe("\\frac{12}{}");
    expect(stripPlaceholders("\\sqrt{\\placeholder{}}")).toBe("\\sqrt{}");
    expect(stripPlaceholders("x+1")).toBe("x+1");
  });
});
