import { describe, expect, it } from "vitest";
import { escapeCell, splitRow } from "./tableText";

describe("GFM 表格文本", () => {
  it("转义竖线留在同一格", () => {
    expect(splitRow("| `a\\|b` | 2 |")).toEqual(["`a|b`", "2"]);
  });

  it("写回时把竖线转义回去", () => {
    expect(escapeCell("`a|b`")).toBe("`a\\|b`");
    expect(splitRow(`| ${escapeCell("`a|b`")} | 2 |`)).toEqual(["`a|b`", "2"]);
  });
});
