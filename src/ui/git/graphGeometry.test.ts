import { describe, expect, it } from "vitest";
import type { GraphRow } from "../../ipc";
import { graphWidth, laneColor, laneX, maxLaneOf, ROW_H, rowGeometry } from "./graphGeometry";

function row(partial: Partial<GraphRow> & Pick<GraphRow, "lane" | "color">): GraphRow {
  return {
    commit: {
      hash: "abc",
      short: "abc",
      author: "t",
      date: "2026-12-23",
      time: 1,
      subject: "s",
      refs: "",
      parents: [],
      labels: [],
    },
    through: [],
    edges: [],
    ...partial,
  };
}

describe("提交图几何", () => {
  it("贯穿列画成整行竖线，颜色跟随列", () => {
    const geo = rowGeometry(row({ lane: 0, color: 2, through: [{ lane: 0, color: 2 }] }), 1);
    expect(geo.paths).toHaveLength(1);
    expect(geo.paths[0]).toMatchObject({ d: `M${laneX(0)} 0V${ROW_H}`, kind: "through", color: 2 });
    expect(geo.node).toEqual({ x: laneX(0), y: ROW_H / 2, color: 2 });
  });

  it("同列父提交不额外画弯线，异列画弯线", () => {
    const same = rowGeometry(
      row({ lane: 0, color: 0, edges: [{ to: 0, color: 0 }], through: [{ lane: 0, color: 0 }] }),
      1,
    );
    expect(same.paths.filter((path) => path.kind === "edge")).toHaveLength(0);

    const merge = rowGeometry(
      row({
        lane: 0,
        color: 0,
        edges: [
          { to: 0, color: 0 },
          { to: 1, color: 3 },
        ],
      }),
      1,
    );
    const edges = merge.paths.filter((path) => path.kind === "edge");
    expect(edges).toHaveLength(1);
    expect(edges[0].color).toBe(3);
    expect(edges[0].d.startsWith(`M${laneX(0)} ${ROW_H / 2}`)).toBe(true);
    expect(edges[0].d.endsWith(`${laneX(1)} ${ROW_H}`)).toBe(true);
  });

  it("画布宽度按最大列号算，至少两列", () => {
    expect(graphWidth(0)).toBe(2 * 14 + 6);
    expect(graphWidth(3)).toBe(4 * 14 + 6);
  });

  it("最大列号覆盖节点、贯穿线与连线，并封顶 19", () => {
    const rows = [
      row({ lane: 1, color: 0, through: [{ lane: 2, color: 1 }], edges: [{ to: 4, color: 2 }] }),
      row({ lane: 25, color: 3 }),
    ];
    expect(maxLaneOf(rows)).toBe(19);
    expect(maxLaneOf([row({ lane: 0, color: 0 })])).toBe(1);
  });

  it("颜色槽位在 10 色内循环", () => {
    expect(laneColor(0)).toBe("var(--git-lane-0)");
    expect(laneColor(10)).toBe("var(--git-lane-0)");
    expect(laneColor(13)).toBe("var(--git-lane-3)");
  });
});
