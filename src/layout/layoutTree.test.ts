import { describe, expect, it } from "vitest";
import {
  MAX_LEAVES,
  clampRatio,
  collectLeaves,
  createLeaf,
  moveTabInTree,
  neighborOf,
  normalize,
  removeLeaf,
  removeTabFromLeaf,
  setRatio,
  splitLeaf,
  splitTabInTree,
} from "./layoutTree";
import type { LayoutNode, SplitNode } from "./layoutTree";

function leaf(id: string): LayoutNode {
  return createLeaf(id);
}

function split(first: LayoutNode, second: LayoutNode, ratio = 0.5): SplitNode {
  return { kind: "split", id: `split-${first.id}`, dir: "row", ratio, first, second };
}

/** 2×2 网格：左上 a、左下 b、右上 c、右下 d。 */
function grid(): LayoutNode {
  return split(
    { ...split(leaf("a"), leaf("b")), dir: "col", id: "left" },
    { ...split(leaf("c"), leaf("d")), dir: "col", id: "right" },
  );
}

describe("不变量 1：至少一个叶子，空叶子关闭时才移除", () => {
  it("移除最后一个叶子后返回 null，由调用方补一个空叶子", () => {
    expect(removeLeaf(leaf("a"), "a")).toBeNull();
  });

  it("关闭空叶子也照做：它只是没有标签，不是不存在", () => {
    const empty = createLeaf("empty");
    const root = split(leaf("a"), empty);
    const next = removeLeaf(root, "empty");
    expect(next?.kind).toBe("leaf");
    expect(collectLeaves(next as LayoutNode).map((item) => item.id)).toEqual(["a"]);
  });
});

describe("不变量 2：不存在只有一个子节点的分屏", () => {
  it("一侧被移除后另一侧直接提升上来", () => {
    const next = removeLeaf(split(leaf("a"), leaf("b")), "b");
    expect(next).toEqual(leaf("a"));
  });

  it("normalize 把缺了子节点的分屏压成剩下的那一侧", () => {
    const broken = { ...split(leaf("a"), leaf("b")), second: null } as unknown as LayoutNode;
    expect(normalize(broken)).toEqual(leaf("a"));
  });

  it("两棵子树里各缺一个子节点时两层都提升", () => {
    const inner = { ...split(leaf("a"), leaf("b")), second: null } as unknown as LayoutNode;
    const outer = split(inner, leaf("c"));
    expect(collectLeaves(normalize(outer) as LayoutNode).map((item) => item.id)).toEqual([
      "a",
      "c",
    ]);
  });
});

describe("不变量 3：ratio 夹在 0.15–0.85", () => {
  it.each([
    [0, 0.15],
    [-3, 0.15],
    [0.5, 0.5],
    [0.9, 0.85],
    [12, 0.85],
  ])("clampRatio(%s) = %s", (input, expected) => {
    expect(clampRatio(input)).toBe(expected);
  });

  it("非有限值退回均分，而不是留下 NaN 让布局塌掉", () => {
    expect(clampRatio(Number.NaN)).toBe(0.5);
    expect(clampRatio(Number.POSITIVE_INFINITY)).toBe(0.5);
  });

  it("setRatio 也不交出越界的值", () => {
    const root = split(leaf("a"), leaf("b"));
    expect((setRatio(root, root.id, 0.02) as SplitNode).ratio).toBe(0.15);
    expect((setRatio(root, root.id, 0.99) as SplitNode).ratio).toBe(0.85);
  });

  it("normalize 顺手夹紧加载出来的越界比例", () => {
    expect((normalize(split(leaf("a"), leaf("b"), 0.01)) as SplitNode).ratio).toBe(0.15);
  });
});

describe("不变量 4：叶子上限 4", () => {
  it("还没到上限时可以继续分屏", () => {
    const root = split(leaf("a"), leaf("b"));
    const next = splitLeaf(root, "a", "right", "c");
    expect(collectLeaves(next).map((item) => item.id)).toEqual(["a", "c", "b"]);
  });

  it("达到上限后原样返回，不生成第 5 个叶子", () => {
    let root: LayoutNode = leaf("a");
    for (const [index, side] of (["right", "bottom", "left"] as const).entries()) {
      root = splitLeaf(root, root.kind === "leaf" ? root.id : "a", side, `x${index}`);
    }
    expect(collectLeaves(root)).toHaveLength(MAX_LEAVES);
    const before = JSON.stringify(root);
    expect(splitLeaf(root, "a", "right", "overflow")).toBe(root);
    expect(JSON.stringify(root)).toBe(before);
  });

  it("目标叶子不存在时不动整棵树", () => {
    const root = split(leaf("a"), leaf("b"));
    expect(splitLeaf(root, "ghost", "left", "c")).toBe(root);
  });

  it("分屏方向决定新叶子落在前面还是后面", () => {
    const root = leaf("a");
    const before = splitLeaf(root, "a", "left", "b") as SplitNode;
    expect(before.dir).toBe("row");
    expect(before.first.id).toBe("b");
    expect(before.second.id).toBe("a");

    const below = splitLeaf(root, "a", "top", "b") as SplitNode;
    expect(below.dir).toBe("col");
    expect(below.first.id).toBe("b");
    expect(below.second.id).toBe("a");
  });
});

describe("不变量 5：neighborOf 取几何最近的那个方向", () => {
  it.each([
    ["a", "right", "c"],
    ["c", "left", "a"],
    ["a", "down", "b"],
    ["c", "down", "d"],
  ] as const)("%s 的 %s 邻居是 %s", (from, dir, expected) => {
    expect(neighborOf(grid(), from, dir)).toBe(expected);
  });

  it("网格左下向右仍是右下，而不是斜上方的右上", () => {
    expect(neighborOf(grid(), "b", "right")).toBe("d");
  });

  it("边缘上没有邻居时返回 null", () => {
    expect(neighborOf(grid(), "a", "left")).toBeNull();
    expect(neighborOf(grid(), "a", "up")).toBeNull();
    expect(neighborOf(grid(), "d", "right")).toBeNull();
  });

  it("不认识这个 id 时返回 null", () => {
    expect(neighborOf(grid(), "ghost", "right")).toBeNull();
  });
});

/** 带标签的叶子：搬运测试都从这一种起步。 */
function tabs(id: string, ids: string[], active = ids[0] ?? null): LayoutNode {
  return createLeaf(id, ids, active);
}

describe("标签搬运：组内换位 / 跨栏搬运 / 搬空收栏", () => {
  it("同一栏内换位，下标按去掉自己之后算", () => {
    const root = tabs("a", ["t1", "t2", "t3"]);
    const moved = moveTabInTree(root, "t1", "a", 2);
    expect(moved?.layout).toEqual(createLeaf("a", ["t2", "t3", "t1"], "t1"));
  });

  it("搬到另一栏的指定位置，来源仍有多篇时保留并选中邻居", () => {
    const root = split(tabs("a", ["t1", "t2"]), tabs("b", ["t3"]));
    const moved = moveTabInTree(root, "t1", "b", 1);
    const leaves = collectLeaves(moved?.layout as LayoutNode);
    expect(leaves.map((item) => item.tabs)).toEqual([["t2"], ["t3", "t1"]]);
    expect(leaves[0].active).toBe("t2");
    expect(leaves[1].active).toBe("t1");
  });

  it("搬空的那一栏被收掉，树回到只剩一栏", () => {
    const root = split(tabs("a", ["t1"]), tabs("b", ["t2"]));
    const moved = moveTabInTree(root, "t1", "b", 0);
    expect(moved?.leafId).toBe("b");
    expect(moved?.layout).toEqual(createLeaf("b", ["t1", "t2"], "t1"));
  });

  it("下标越界时夹到末尾，不会把标签丢掉", () => {
    const root = split(tabs("a", ["t1"]), tabs("b", ["t2"]));
    const moved = moveTabInTree(root, "t1", "b", 99);
    expect(collectLeaves(moved?.layout as LayoutNode)[0].tabs).toEqual(["t2", "t1"]);
  });

  it("目标叶子不存在时返回 null", () => {
    expect(moveTabInTree(tabs("a", ["t1"]), "t1", "ghost", 0)).toBeNull();
  });
});

describe("拖拽分屏：在目标叶子一侧开出新栏", () => {
  it("把标签搬进新栏，原来的栏留下其余标签", () => {
    const root = tabs("a", ["t1", "t2"]);
    const moved = splitTabInTree(root, "t1", "a", "right", "fresh");
    const leaves = collectLeaves(moved?.layout as LayoutNode);
    expect(leaves.map((item) => item.id)).toEqual(["a", "fresh"]);
    expect(leaves[0].tabs).toEqual(["t2"]);
    expect(leaves[1].tabs).toEqual(["t1"]);
  });

  it("同一栏只有这一篇时拒绝：搬过去主栏就空了", () => {
    expect(splitTabInTree(tabs("a", ["t1"]), "t1", "a", "right", "fresh")).toBeNull();
  });

  it("从别的栏搬过来时，来源搬空就收掉，叶子总数不变", () => {
    const root = split(tabs("a", ["t1"]), tabs("b", ["t2", "t3"]));
    const moved = splitTabInTree(root, "t1", "b", "bottom", "fresh");
    const leaves = collectLeaves(moved?.layout as LayoutNode);
    expect(leaves).toHaveLength(2);
    expect(leaves.map((item) => item.id).sort()).toEqual(["b", "fresh"]);
  });

  it("叶子数到上限时拒绝，交给调用方退回普通搬运", () => {
    let root: LayoutNode = tabs("a", ["t1", "t2"]);
    for (let index = 0; index < MAX_LEAVES - 1; index += 1) {
      root = splitLeaf(root, "a", "right", `x${index}`);
    }
    expect(collectLeaves(root)).toHaveLength(MAX_LEAVES);
    expect(splitTabInTree(root, "t1", "a", "left", "overflow")).toBeNull();
  });
});

describe("摘标签：只收失去最后一个标签的那一叶", () => {
  it("同一叶里还有别的标签：只把选中项换到邻居", () => {
    const next = removeTabFromLeaf(tabs("a", ["t1", "t2"]), "a", "t1") as LayoutNode;
    const [only] = collectLeaves(next);
    expect(only.tabs).toEqual(["t2"]);
    expect(only.active).toBe("t2");
  });

  it("这一叶空了就收掉，兄弟栏连同标签原样保留", () => {
    const root = split(tabs("a", ["t1"]), tabs("b", ["t2"]));
    const next = removeTabFromLeaf(root, "a", "t1") as LayoutNode;
    const leaves = collectLeaves(next);
    expect(leaves).toHaveLength(1);
    expect(leaves[0].id).toBe("b");
    expect(leaves[0].tabs).toEqual(["t2"]);
  });

  it("另一栏的空窗格不受影响：分屏出来的窗格不会因为别处关标签而消失", () => {
    // 用户点了分屏（右栏空着），然后在左栏关掉一个标签
    const root = split(tabs("a", ["t1", "t2"]), leaf("empty"));
    const next = removeTabFromLeaf(root, "a", "t1") as LayoutNode;
    const leaves = collectLeaves(next);
    expect(leaves.map((item) => item.id)).toEqual(["a", "empty"]);
    expect(leaves[0].tabs).toEqual(["t2"]);
  });

  it("只剩这一叶时保留空纸，由调用方补位", () => {
    const next = removeTabFromLeaf(tabs("a", ["t1"]), "a", "t1") as LayoutNode;
    expect(next.kind).toBe("leaf");
    expect(collectLeaves(next)[0].tabs).toEqual([]);
  });

  it("叶子不存在时返回 null，调用方不动布局", () => {
    expect(removeTabFromLeaf(tabs("a", ["t1"]), "ghost", "t1")).toBeNull();
  });
});
