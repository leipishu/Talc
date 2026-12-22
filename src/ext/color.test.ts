import { describe, expect, it } from "vitest";
import { srgbToRgb } from "./color";

describe("srgb color normalization", () => {
  it("converts opaque and translucent srgb colors", () => {
    expect(srgbToRgb("color(srgb 0.188235 0.188235 0.196078)")).toBe("rgb(48, 48, 50)");
    expect(srgbToRgb("color(srgb 0.470588 0.470588 0.501961 / 0.2)")).toBe(
      "rgba(120, 120, 128, 0.2)",
    );
  });

  it("leaves traditional colors to the caller", () => {
    expect(srgbToRgb("rgba(255, 255, 255, 0.14)")).toBeNull();
    expect(srgbToRgb("#303032")).toBeNull();
  });
});
