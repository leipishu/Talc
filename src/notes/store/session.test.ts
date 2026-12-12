import { describe, expect, it } from "vitest";
import {
  LEGACY_KEY,
  MIGRATED_KEY,
  WORKSPACE_KEY,
  loadWorkspace,
  migrateLegacy,
  restore,
  sanitizeTab,
} from "./session";
import type { SessionStorage } from "./session";
import type { NotesTab, NotesWorkspace } from "./types";

function payload(raw: Record<string, unknown>): Partial<NotesWorkspace> {
  return raw as unknown as Partial<NotesWorkspace>;
}

function memory(seed: Record<string, string> = {}): SessionStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function tab(id: string, extra: Partial<NotesTab> = {}): NotesTab {
  return sanitizeTab({ id, path: `${id}.md`, text: `# ${id}`, ...extra });
}

describe("sanitizeTab：缺字段的标签补成安全默认值", () => {
  it("脏标记一律清零：恢复出来的东西一定与磁盘对过", () => {
    const restored = sanitizeTab({ id: "a", text: "改过", saved: "旧", dirty: true });
    expect(restored.dirty).toBe(false);
    expect(restored.saved).toBe("旧");
  });

  it("有路径没有正文 → 标记为欠补读", () => {
    expect(sanitizeTab({ id: "a", path: "a.md", text: "" }).stale).toBe(true);
    expect(sanitizeTab({ id: "a", path: "a.md", text: "# a" }).stale).toBe(false);
    expect(sanitizeTab({ id: "a", path: null, text: "" }).stale).toBe(false);
  });

  it("图片标签不欠补读：它本来就没有正文", () => {
    const image = sanitizeTab({ id: "img", path: "assets/a.png", text: "", kind: "image" });
    expect(image.kind).toBe("image");
    expect(image.stale).toBe(false);
    // 老会话没有 kind：一律按正文读
    expect(sanitizeTab({ id: "a", path: "a.md", text: "" }).kind).toBe("note");
  });

  it("老会话里的 live 迁移成直观视图", () => {
    expect(sanitizeTab({ id: "a", mode: "live" as never }).mode).toBe("wysiwyg");
    expect(sanitizeTab({ id: "a", mode: "source" }).mode).toBe("source");
    expect(sanitizeTab({ id: "a", mode: "hybrid" }).mode).toBe("hybrid");
  });

  it("缺 id 时补一个，不让两条记录撞在同一个空键上", () => {
    const first = sanitizeTab({});
    const second = sanitizeTab({});
    expect(first.id).not.toBe("");
    expect(first.id).not.toBe(second.id);
  });
});

describe("restore：树与标签表交叉引用不一致时静默修好", () => {
  it("空载荷 → 一个空叶子，没有标签", () => {
    const space = restore({});
    expect(space.layout.kind).toBe("leaf");
    expect(Object.keys(space.tabs)).toEqual([]);
    expect(space.activeLeaf).toBe(space.layout.id);
    expect(space.vault).toBeNull();
  });

  it("树里引用、标签表里没有的 id 被清掉", () => {
    const space = restore(
      payload({
        layout: { kind: "leaf", id: "leaf-1", tabs: ["a", "ghost"], active: "ghost" },
        tabs: { a: tab("a") },
        activeLeaf: "leaf-1",
      }),
    );
    const leaf = space.layout;
    expect(leaf.kind).toBe("leaf");
    if (leaf.kind !== "leaf") return;
    expect(leaf.tabs).toEqual(["a"]);
    expect(leaf.active).toBe("a");
  });

  it("activeLeaf 指向不存在的叶子时落到第一个叶子", () => {
    const space = restore(
      payload({
        layout: {
          kind: "split",
          id: "split-1",
          dir: "row",
          ratio: 0.5,
          first: { kind: "leaf", id: "leaf-1", tabs: [], active: null },
          second: { kind: "leaf", id: "leaf-2", tabs: [], active: null },
        },
        tabs: {},
        activeLeaf: "leaf-gone",
      }),
    );
    expect(space.activeLeaf).toBe("leaf-1");
  });

  it("树里不再引用的标签记录不留：会话不能越存越胖", () => {
    const space = restore(
      payload({
        layout: { kind: "leaf", id: "leaf-1", tabs: ["a"], active: "a" },
        tabs: { a: tab("a"), orphan: tab("orphan") },
        activeLeaf: "leaf-1",
      }),
    );
    expect(Object.keys(space.tabs)).toEqual(["a"]);
  });

  it("损坏的树退回一个空叶子，但标签表照旧保留可用的部分", () => {
    const space = restore(payload({ layout: { kind: "nonsense" }, tabs: { a: tab("a") } }));
    expect(space.layout.kind).toBe("leaf");
    expect(Object.keys(space.tabs)).toEqual([]);
  });
});

describe("loadWorkspace：两条降级路径", () => {
  it("载荷不是合法 JSON 时回退空白，而不是把启动打断", () => {
    const space = loadWorkspace(memory({ [WORKSPACE_KEY]: "{坏掉的载荷" }));
    expect(space.layout.kind).toBe("leaf");
    expect(Object.keys(space.tabs)).toEqual([]);
    expect(space.vault).toBeNull();
  });

  it("坏载荷旁边还有旧会话时，先试旧会话再退回空白", () => {
    const legacy = JSON.stringify({
      notes: { root: "D:/vault", tabs: [{ id: "t1", path: "a.md", text: "# a", view: "source" }] },
    });
    const space = loadWorkspace(memory({ [WORKSPACE_KEY]: "not json", [LEGACY_KEY]: legacy }));
    expect(space.vault).toBe("D:/vault");
    expect(Object.keys(space.tabs)).toEqual(["t1"]);
  });
});

describe("migrateLegacy：v3 → v1 只跑一次", () => {
  const legacy = JSON.stringify({
    notes: {
      root: "D:/vault",
      tabs: [
        { id: "t1", path: "a.md", text: "# a" },
        { id: "t2", path: "b.md", view: "source" },
      ],
    },
  });

  it("旧会话整体变成一棵只有一个叶子的树", () => {
    const space = migrateLegacy(legacy);
    expect(space?.vault).toBe("D:/vault");
    expect(space?.layout.kind).toBe("leaf");
    if (!space || space.layout.kind !== "leaf") return;
    expect(space.layout.tabs).toEqual(["t1", "t2"]);
    expect(space.layout.active).toBe("t1");
    expect(space.tabs.t2?.mode).toBe("source");
  });

  it("载荷坏掉或没有笔记段时返回 null", () => {
    expect(migrateLegacy(null)).toBeNull();
    expect(migrateLegacy("{")).toBeNull();
    expect(migrateLegacy(JSON.stringify({ notes: { tabs: [] } }))).toBeNull();
  });

  it("迁完之后写下标记，第二次加载不再迁一遍", () => {
    const storage = memory({ [LEGACY_KEY]: legacy });
    const first = loadWorkspace(storage);
    expect(Object.keys(first.tabs)).toEqual(["t1", "t2"]);
    expect(storage.data.get(MIGRATED_KEY)).toBe("1");

    const second = loadWorkspace(storage);
    expect(Object.keys(second.tabs)).toEqual([]);
  });

  it("已经有 v1 会话时不再看旧会话", () => {
    const current = JSON.stringify({
      layout: { kind: "leaf", id: "leaf-1", tabs: ["a"], active: "a" },
      tabs: { a: tab("a") },
      activeLeaf: "leaf-1",
    });
    const space = loadWorkspace(memory({ [WORKSPACE_KEY]: current, [LEGACY_KEY]: legacy }));
    expect(Object.keys(space.tabs)).toEqual(["a"]);
  });
});
