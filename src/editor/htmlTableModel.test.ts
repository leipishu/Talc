import { describe, expect, it } from "vitest";
import { htmlTable, merge, scanHtmlTable, split } from "./htmlTableModel";

const SAMPLE = `<table>
  <thead>
    <tr><th>分组</th><th>项目</th><th>Q1</th></tr>
  </thead>
  <tbody>
    <tr><td rowspan="2">研发</td><td>后端</td><td>100</td></tr>
    <tr><td>前端</td><td>90</td></tr>
    <tr><td colspan="3">合计</td></tr>
  </tbody>
</table>`;

describe("HTML 表格模型", () => {
  it("按网格铺开 rowspan / colspan", () => {
    const data = scanHtmlTable(SAMPLE);
    expect(data).not.toBeNull();
    if (!data) return;
    expect(data.rows[1]).toEqual(["研发", "后端", "100"]);
    // 第二行的「前端」落在第 2 列，而不是被 rowspan 顶到第 1 列
    expect(data.rows[2]).toEqual(["", "前端", "90"]);
    expect(data.spans[1][0]).toEqual({ rowspan: 2, colspan: 1 });
    expect(data.spans[2][0]).toBeNull();
    expect(data.rows[3]).toEqual(["合计", "", ""]);
  });

  it("合并矩形区域后能写回带 rowspan/colspan 的源码", () => {
    const data = scanHtmlTable(SAMPLE);
    if (!data) throw new Error("解析失败");
    const merged = merge(data, { r1: 1, r2: 2, c1: 1, c2: 2 });
    expect(merged).not.toBeNull();
    if (!merged) return;
    const html = htmlTable(merged);
    expect(html).toContain('rowspan="2"');
    expect(html).toContain('colspan="2"');
  });

  it("已经跨行的格子不参与再次合并", () => {
    const data = scanHtmlTable(SAMPLE);
    if (!data) throw new Error("解析失败");
    // (1,0) 是 rowspan=2 的格子，区域里有它就不能合并
    expect(merge(data, { r1: 1, r2: 2, c1: 0, c2: 1 })).toBeNull();
  });

  it("拆分把合并过的格子还原", () => {
    const data = scanHtmlTable(SAMPLE);
    if (!data) throw new Error("解析失败");
    const split1 = split(data, { r1: 1, r2: 1, c1: 0, c2: 0 });
    expect(split1).not.toBeNull();
    if (!split1) return;
    expect(split1.spans[1][0]).toEqual({ rowspan: 1, colspan: 1 });
    expect(split1.spans[2][0]).toEqual({ rowspan: 1, colspan: 1 });
  });
});
