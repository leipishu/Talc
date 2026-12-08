import { describe, expect, it } from "vitest";
import { collectLeaves } from "../../layout/layoutTree";
import { layoutFromLegacy, pruneEmptyLeaves, readLayout } from "./migrate";

describe("layoutFromLegacy", () => {
  it("没有副栏时只有主栏", () => {
    const layout = layoutFromLegacy({ splitOpen: false });
    expect(collectLeaves(layout).map((leaf) => leaf.id)).toEqual(["main"]);
  });

  it("副栏在右侧：主栏在前，方向是 row", () => {
    const layout = layoutFromLegacy({ splitOpen: true, splitSide: "right" });
    expect(layout.kind).toBe("split");
    if (layout.kind !== "split") return;
    expect(layout.dir).toBe("row");
    expect(collectLeaves(layout).map((leaf) => leaf.id)).toEqual(["main", "split"]);
  });

  it("副栏在上：副栏排在主栏前面，方向是 col", () => {
    const layout = layoutFromLegacy({ splitOpen: true, splitSide: "top" });
    if (layout.kind !== "split") throw new Error("应当是分屏");
    expect(layout.dir).toBe("col");
    expect(collectLeaves(layout).map((leaf) => leaf.id)).toEqual(["split", "main"]);
  });
});

describe("readLayout", () => {
  it("形状不对的载荷整棵丢掉", () => {
    expect(readLayout(null)).toBeNull();
    expect(readLayout({ kind: "leaf" })).toBeNull();
    expect(readLayout({ kind: "split", id: "s", first: { kind: "leaf", id: "a" } })).toBeNull();
  });

  it("读回来的比例会被夹到 0.15–0.85", () => {
    const layout = readLayout({
      kind: "split",
      id: "s",
      dir: "row",
      ratio: 4,
      first: { kind: "leaf", id: "a", tabs: ["t1"], active: "t1" },
      second: { kind: "leaf", id: "b", tabs: [], active: null },
    });
    if (!layout || layout.kind !== "split") throw new Error("应当读出来");
    expect(layout.ratio).toBe(0.85);
  });
});

describe("pruneEmptyLeaves", () => {
  it("空叶子收掉，只剩一叶时保留", () => {
    const layout = layoutFromLegacy({ splitOpen: true });
    const pruned = pruneEmptyLeaves(layout);
    expect(collectLeaves(pruned)).toHaveLength(1);
    expect(pruneEmptyLeaves(pruned)).toBe(pruned);
  });

  it("有标签的叶子不动", () => {
    const layout = readLayout({
      kind: "split",
      id: "s",
      dir: "row",
      ratio: 0.5,
      first: { kind: "leaf", id: "a", tabs: ["t1"], active: "t1" },
      second: { kind: "leaf", id: "b", tabs: [], active: null },
    });
    if (!layout) throw new Error("应当读出来");
    expect(collectLeaves(pruneEmptyLeaves(layout)).map((leaf) => leaf.id)).toEqual(["a"]);
  });
});
