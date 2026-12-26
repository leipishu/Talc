import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EditorView } from "@codemirror/view";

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

function installDomStubs(): void {
  Object.defineProperty(globalThis, "window", {
    value: globalThis,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "location", { value: { search: "" }, configurable: true });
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
  Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
}

type CacheModule = typeof import("./cache");
type WorkspaceModule = typeof import("../store/workspace");
type ViewModule = typeof import("../../app/modes/view");
type StateModule = typeof import("../../app/modes/state");

let cache: CacheModule;
let ws: WorkspaceModule;
let viewMod: ViewModule;
let stateMod: StateModule;

function fakeView(): EditorView {
  return { destroy: () => undefined } as unknown as EditorView;
}

beforeAll(async () => {
  installDomStubs();
  cache = await import("./cache");
  ws = await import("../store/workspace");
  viewMod = await import("../../app/modes/view");
  stateMod = await import("../../app/modes/state");
});

beforeEach(() => {
  cache.clearViews();
  stateMod.setRoute("notes");
});

describe("笔记 activeView 查询", () => {
  it("按笔记 workspace.activeLeaf 取视图，叶子 id 不是 main 也能取到", () => {
    const view = fakeView();
    ws.setWorkspace("activeLeaf", "leaf-abc");
    cache.keepView("leaf-abc", view);
    expect(viewMod.activeView()).toBe(view);
  });

  it("切换活动叶子后 activeView 跟着新叶子走", () => {
    const left = fakeView();
    const right = fakeView();
    cache.keepView("leaf-left", left);
    cache.keepView("leaf-right", right);
    ws.setWorkspace("activeLeaf", "leaf-left");
    expect(viewMod.activeView()).toBe(left);
    ws.setWorkspace("activeLeaf", "leaf-right");
    expect(viewMod.activeView()).toBe(right);
  });

  it("当前叶子没有视图时返回 null，不读共享会话的空壳投影", () => {
    ws.setWorkspace("activeLeaf", "leaf-empty");
    expect(viewMod.activeView()).toBeNull();
  });
});
