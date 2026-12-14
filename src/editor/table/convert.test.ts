import { describe, expect, it } from "vitest";
import { parseGfm, serializeGfm } from "./gfm";
import { htmlTable, scanHtmlTable } from "./html";
import { merge, split } from "./grid";

const SAMPLE = "| 名称 | 说明 |\n| :--- | ---: |\n| `code` | **粗** 与 [链接](https://a.b) |";

describe("Markdown 表格 ⇄ HTML 表格", () => {
  it("往返不丢行内标记与列对齐", () => {
    const grid = parseGfm(SAMPLE);
    if (!grid) throw new Error("解析失败");

    const html = htmlTable(grid);
    expect(html).toContain('style="text-align:left"');
    expect(html).toContain('style="text-align:right"');

    const back = scanHtmlTable(html);
    if (!back) throw new Error("HTML 解析失败");
    expect(serializeGfm(back)).toBe(SAMPLE);
  });

  it("合并之后写不出 GFM，拆分之后又能写回", () => {
    const grid = parseGfm(SAMPLE);
    if (!grid) throw new Error("解析失败");

    const merged = merge(grid, { r1: 0, r2: 1, c1: 0, c2: 1 });
    if (!merged) throw new Error("合并失败");
    expect(serializeGfm(merged)).toBeNull();

    // 合并后的 HTML 源码再读回来，仍然是"有跨度"的表
    const back = scanHtmlTable(htmlTable(merged));
    if (!back) throw new Error("HTML 解析失败");
    expect(back.header).toBe(true);
    expect(serializeGfm(back)).toBeNull();

    const flat = split(back, { row: 0, col: 0 });
    if (!flat) throw new Error("拆分失败");
    expect(serializeGfm(flat)).not.toBeNull();
  });

  it("手写的行内标签读成 Markdown，不是纯文本", () => {
    const data = scanHtmlTable(
      "<table><tbody><tr><td><strong>粗</strong></td><td><code>x</code></td></tr></tbody></table>",
    );
    if (!data) throw new Error("解析失败");
    expect(data.rows[0][0]).toBe("**粗**");
    expect(data.rows[0][1]).toBe("`x`");
    expect(data.header).toBe(false);
  });

  it("合并的文本拼接顺序是阅读顺序", () => {
    const grid = parseGfm("| a | b |\n| --- | --- |\n| c | d |");
    if (!grid) throw new Error("解析失败");
    const merged = merge(grid, { r1: 0, r2: 1, c1: 0, c2: 1 });
    expect(merged?.rows[0][0]).toBe("a b c d");
  });
});
