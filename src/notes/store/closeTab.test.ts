import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotesTab } from "./types";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

type TabsModule = typeof import("./tabs");
type IoModule = typeof import("../io");
type WorkspaceModule = typeof import("./workspace");

let tabsMod: TabsModule;
let ioMod: IoModule;
let wsMod: WorkspaceModule;
let fsMod: typeof import("../fs");

function makeTab(id: string, path: string, text: string, dirty: boolean): NotesTab {
  return {
    id,
    path,
    text,
    saved: dirty ? "" : text,
    dirty,
    stale: false,
    external: false,
    scroll: 0,
    kind: "note",
    encoding: "utf-8",
    mode: "wysiwyg",
    lastActive: Date.now(),
    cursor: null,
    pinned: false,
  };
}

function mountTabs(list: NotesTab[], active?: string): void {
  const leafId = "leaf-test";
  wsMod.setWorkspace("layout", {
    kind: "leaf",
    id: leafId,
    tabs: list.map((tab) => tab.id),
    active: active ?? list[0]?.id ?? null,
  });
  wsMod.setWorkspace("activeLeaf", leafId);
  for (const tab of list) {
    wsMod.setWorkspace("tabs", tab.id, tab);
  }
}

function installDomStubs(): void {
  Object.defineProperty(globalThis, "window", {
    value: globalThis,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "location", {
    value: { search: "" },
    configurable: true,
  });
  Object.defineProperty(globalThis, "document", {
    value: {
      documentElement: {
        lang: "",
        dataset: {},
        style: { getPropertyValue: () => "", setProperty: () => {} },
      },
    },
    configurable: true,
  });
  Object.defineProperty(globalThis, "matchMedia", {
    value: () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
    configurable: true,
  });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ getPropertyValue: () => "" }),
    configurable: true,
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: memoryStorage(),
    configurable: true,
  });
}

beforeAll(async () => {
  installDomStubs();
  tabsMod = await import("./tabs");
  ioMod = await import("../io");
  wsMod = await import("./workspace");
  fsMod = await import("../fs");
});

beforeEach(() => {
  vi.restoreAllMocks();
  wsMod.dropTabs(Object.keys(wsMod.workspace.tabs));
  wsMod.setWorkspace("vault", "D:/vault-test");
});

describe("closeTab 关闭前落盘", () => {
  it("脏标签先写盘再删记录，磁盘写入了最新文本", async () => {
    const spy = vi.spyOn(fsMod, "writeNote").mockResolvedValue(undefined);
    mountTabs([makeTab("t1", "D:/vault-test/a.md", "刚敲完的字\n", true)]);
    await tabsMod.closeTab("t1");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[2]).toBe("刚敲完的字\n");
    expect(wsMod.workspace.tabs.t1).toBeUndefined();
  });

  it("写盘失败时保留脏标签不关，避免丢字", async () => {
    vi.spyOn(fsMod, "writeNote").mockRejectedValueOnce(new Error("disk full"));
    mountTabs([makeTab("t1", "D:/vault-test/a.md", "写不进去的内容", true)]);
    await tabsMod.closeTab("t1");
    expect(wsMod.workspace.tabs.t1?.text).toBe("写不进去的内容");
  });

  it("回收站关闭（save:false）不写回原路径", async () => {
    const spy = vi.spyOn(fsMod, "writeNote");
    mountTabs([makeTab("t1", "D:/vault-test/a.md", "不该写回的内容", true)]);
    await tabsMod.closeTab("t1", { save: false });
    expect(wsMod.workspace.tabs.t1).toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
  });

  it("干净标签同步关闭，关掉后台标签不抢当前焦点", async () => {
    const spy = vi.spyOn(fsMod, "writeNote");
    mountTabs(
      [
        makeTab("t1", "D:/vault-test/a.md", "a", false),
        makeTab("t2", "D:/vault-test/b.md", "b", false),
      ],
      "t2",
    );
    await tabsMod.closeTab("t1");
    expect(wsMod.workspace.tabs.t1).toBeUndefined();
    expect(tabsMod.activeTab()?.id).toBe("t2");
    expect(spy).not.toHaveBeenCalled();
  });

  it("关闭其他标签会把脏兄弟写盘后收掉并保持目标激活", async () => {
    const spy = vi.spyOn(fsMod, "writeNote").mockResolvedValue(undefined);
    mountTabs(
      [
        makeTab("keep", "D:/vault-test/a.md", "保留正文", false),
        makeTab("drop", "D:/vault-test/b.md", "兄弟标签新输入", true),
      ],
      "keep",
    );
    await tabsMod.closeOthers("keep");
    expect(Object.keys(wsMod.workspace.tabs)).toEqual(["keep"]);
    expect(tabsMod.activeTab()?.id).toBe("keep");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[1]).toContain("b.md");
    expect(await ioMod.saveTab("keep")).toBe(true);
  });
});

describe("closeTab 缓存清理", () => {
  it("关闭后清掉状态缓存，并忽略晚到的 keepState 回写", async () => {
    const { EditorState } = await import("@codemirror/state");
    const cache = await import("../editor/cache");
    mountTabs([makeTab("t-cache", "D:/vault-test/c.md", "正文", false)]);
    const state = EditorState.create({ doc: "正文" });
    cache.keepState("t-cache", state);
    expect(cache.stateOf("t-cache")).not.toBeNull();

    await tabsMod.closeTab("t-cache");
    expect(cache.stateOf("t-cache")).toBeNull();

    // 模拟 EditorSession.destroy 晚到的 saveState
    cache.keepState("t-cache", state);
    expect(cache.stateOf("t-cache")).toBeNull();
  });
});
