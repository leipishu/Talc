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
      parents: ["p"],
      labels: [],
    },
    fromAbove: false,
    through: [],
    joins: [],
    edges: [],
    ...partial,
  };
}

describe("提交图泳道", () => {
  it("贯穿列画成整行竖线，颜色跟随列", () => {
    const geo = rowGeometry(row({ lane: 1, color: 0, through: [{ from: 0, to: 0, color: 2 }] }), 1);
    expect(geo.paths).toHaveLength(2);
    expect(geo.paths[0]).toEqual({ d: `M${laneX(0)} 0V${ROW_H}`, color: 2, kind: "through" });
    expect(geo.node).toEqual({ x: laneX(1), y: ROW_H / 2, color: 0, kind: "normal" });
  });

  it("列左移画成圆角折线而不是斜线", () => {
    const geo = rowGeometry(row({ lane: 0, color: 0, through: [{ from: 1, to: 0, color: 3 }] }), 1);
    const shift = geo.paths.find((path) => path.kind === "shift");
    expect(shift?.d).toBe("M22 0V6A5 5 0 0 1 17 11H16A5 5 0 0 0 11 16V22");
  });

  it("重复列以整列宽圆弧弯入节点", () => {
    const base = row({ lane: 0, color: 0 });
    const geo = rowGeometry(
      row({
        lane: 0,
        color: 0,
        fromAbove: true,
        joins: [{ lane: 1, color: 3 }],
        commit: { ...base.commit, parents: [] },
      }),
      1,
    );
    const join = geo.paths.find((path) => path.kind === "join");
    expect(join).toEqual({ d: "M22 0A11 11 0 0 1 11 11H11", color: 3, kind: "join" });
    expect(geo.paths.filter((path) => path.kind === "stem").map((path) => path.d)).toEqual([
      "M11 0V11",
    ]);
  });

  it("节点上下竖线由 fromAbove 与父提交数决定", () => {
    const tip = rowGeometry(row({ lane: 0, color: 1, fromAbove: false }), 0);
    expect(tip.paths.filter((path) => path.kind === "stem").map((path) => path.d)).toEqual([
      "M11 11V22",
    ]);

    const root = rowGeometry(
      row({
        lane: 0,
        color: 1,
        fromAbove: true,
        commit: { ...row({ lane: 0, color: 1 }).commit, parents: [] },
      }),
      0,
    );
    expect(root.paths.filter((path) => path.kind === "stem").map((path) => path.d)).toEqual([
      "M11 0V11",
    ]);
  });
});

describe("提交图节点", () => {
  it("合并连线从节点水平向右，再以列宽为半径弯下", () => {
    const adjacent = rowGeometry(
      row({
        lane: 0,
        color: 0,
        edges: [{ to: 1, color: 3 }],
        commit: { ...row({ lane: 0, color: 0 }).commit, parents: ["a", "b"] },
      }),
      1,
    );
    const merge = adjacent.paths.find((path) => path.kind === "merge");
    expect(merge).toEqual({ d: "M11 11A11 11 0 0 1 22 22", color: 3, kind: "merge" });
    expect(adjacent.node.kind).toBe("merge");

    const skipped = rowGeometry(row({ lane: 0, color: 0, edges: [{ to: 2, color: 4 }] }), 2);
    expect(skipped.paths.find((path) => path.kind === "merge")?.d).toBe(
      "M11 11H22A11 11 0 0 1 33 22",
    );
  });

  it("HEAD 节点单独成一种样式", () => {
    const geo = rowGeometry(
      row({
        lane: 0,
        color: 5,
        commit: {
          ...row({ lane: 0, color: 5 }).commit,
          labels: [{ name: "main", kind: "local", is_head: true }],
        },
      }),
      0,
    );
    expect(geo.node.kind).toBe("head");
  });
});

describe("提交图画布", () => {
  it("宽度按最大列号算，最左留出一个列宽", () => {
    expect(laneX(0)).toBe(11);
    expect(laneX(2)).toBe(33);
    expect(graphWidth(0)).toBe(2 * 11);
    expect(graphWidth(3)).toBe(5 * 11);
  });

  it("最大列号覆盖节点、贯穿线、重复列与连线，并封顶 19", () => {
    const rows = [
      row({
        lane: 1,
        color: 0,
        through: [{ from: 0, to: 2, color: 1 }],
        joins: [{ lane: 3, color: 2 }],
        edges: [{ to: 4, color: 3 }],
      }),
      row({ lane: 25, color: 3 }),
    ];
    expect(maxLaneOf(rows)).toBe(19);
    expect(maxLaneOf([row({ lane: 0, color: 0 })])).toBe(0);
  });

  it("颜色槽位在 10 色内循环", () => {
    expect(laneColor(0)).toBe("var(--git-lane-0)");
    expect(laneColor(10)).toBe("var(--git-lane-0)");
    expect(laneColor(13)).toBe("var(--git-lane-3)");
  });
});
