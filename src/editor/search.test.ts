import { beforeAll, describe, expect, it } from "vitest";
import type { EditorState } from "@codemirror/state";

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

function installStubs(): void {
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

let mod: typeof import("./search");
let cm: typeof import("@codemirror/search");
let stateMod: typeof import("@codemirror/state");
let i18n: typeof import("../i18n");

beforeAll(async () => {
  installStubs();
  mod = await import("./search");
  cm = await import("@codemirror/search");
  stateMod = await import("@codemirror/state");
  i18n = await import("../i18n");
});

function makeState(): EditorState {
  return stateMod.EditorState.create({ doc: "alpha beta alpha", extensions: [mod.editorSearch()] });
}

describe("editorSearch", () => {
  it("面板文案走本地化 phrases", () => {
    const state = makeState();
    expect(state.phrase("Find")).toBe(i18n.t("editor.search.find"));
    expect(state.phrase("Replace")).toBe(i18n.t("editor.search.replace"));
    expect(state.phrase("match case")).toBe(i18n.t("editor.search.matchCase"));
    expect(state.phrase("replace all")).toBe(i18n.t("editor.search.replaceAll"));
    // $ 占位符由 CodeMirror 按参数替换
    expect(state.phrase("replaced $ matches", 3)).toContain("3");
  });

  it("查询条件（大小写 / 全词 / 正则 / 替换串）可经 state 生效", () => {
    const state = makeState();
    const next = state.update({
      effects: cm.setSearchQuery.of(
        new cm.SearchQuery({
          search: "alpha",
          caseSensitive: true,
          wholeWord: true,
          regexp: false,
          replace: "beta",
        }),
      ),
    }).state;
    const query = cm.getSearchQuery(next);
    expect(query.search).toBe("alpha");
    expect(query.caseSensitive).toBe(true);
    expect(query.wholeWord).toBe(true);
    expect(query.replace).toBe("beta");
  });

  it("键位保留查找与上下跳转，避开已有全局快捷键", () => {
    const keys = mod.searchKeymapForEditor().map((binding) => binding.key);
    expect(keys).toContain("Mod-f");
    expect(keys).toContain("F3");
    expect(keys).toContain("Mod-g");
    expect(keys).toContain("Escape");
    expect(keys).not.toContain("Mod-Shift-l");
    expect(keys).not.toContain("Mod-Alt-g");
    expect(keys).not.toContain("Mod-d");
  });
});
