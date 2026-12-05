import { createStore, produce } from "solid-js/store";
import { collectLeaves, createLeaf, isLeaf, mapLeaves, normalize } from "../layout/layoutTree";
import type { LayoutNode } from "../layout/layoutTree";
import type { NotesTab, NotesWorkspace } from "./types";

const KEY = "talc.notes.workspace.v1";
const LEGACY_KEY = "talc.sessions.v3";
const MIGRATED_KEY = "talc.notes.migrated.v1";

let counter = 0;

export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}

export function blankWorkspace(): NotesWorkspace {
  const leaf = createLeaf(newId("leaf"));
  return {
    version: 1,
    vault: null,
    layout: leaf,
    tabs: {},
    activeLeaf: leaf.id,
    left: { open: true, width: 268, view: "files" },
    right: { open: false, width: 300, view: "backlinks" },
    preview: { open: true, width: 380, height: 260 },
    ribbon: "files",
    statusBar: true,
  };
}

export function sanitizeTab(raw: Partial<NotesTab>): NotesTab {
  const text = typeof raw.text === "string" ? raw.text : "";
  const path = typeof raw.path === "string" ? raw.path : null;
  return {
    id: typeof raw.id === "string" && raw.id !== "" ? raw.id : newId("tab"),
    path,
    text,
    saved: typeof raw.saved === "string" ? raw.saved : text,
    dirty: false,
    // 有路径却没有正文 = 干净标签只存了路径，挂载前要补读
    stale: path !== null && text === "",
    external: false,
    // 老会话里存的是 "live"（当时只有两档），迁移成"直观"
    mode: raw.mode === "source" ? "source" : raw.mode === "hybrid" ? "hybrid" : "wysiwyg",
    encoding: typeof raw.encoding === "string" && raw.encoding ? raw.encoding : "utf-8",
    scroll: typeof raw.scroll === "number" ? raw.scroll : 0,
    cursor: raw.cursor ?? null,
    pinned: raw.pinned === true,
    lastActive: typeof raw.lastActive === "number" ? raw.lastActive : 0,
  };
}

function parseNode(raw: unknown): LayoutNode | null {
  if (!raw || typeof raw !== "object") return null;
  const node = raw as Record<string, unknown>;

  if (node.kind === "leaf") {
    const tabs = Array.isArray(node.tabs)
      ? node.tabs.filter((item): item is string => typeof item === "string")
      : [];
    const active =
      typeof node.active === "string" && tabs.includes(node.active)
        ? node.active
        : (tabs[0] ?? null);
    return createLeaf(typeof node.id === "string" ? node.id : newId("leaf"), tabs, active);
  }

  if (node.kind === "split") {
    const first = parseNode(node.first);
    const second = parseNode(node.second);
    if (!first || !second) return null;
    return {
      kind: "split",
      id: typeof node.id === "string" ? node.id : newId("split"),
      dir: node.dir === "col" ? "col" : "row",
      ratio: typeof node.ratio === "number" ? node.ratio : 0.5,
      first,
      second,
    };
  }

  return null;
}

function parseTabs(raw: unknown): Record<string, NotesTab> {
  const out: Record<string, NotesTab> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const item of Object.values(raw as Record<string, unknown>)) {
    if (!item || typeof item !== "object") continue;
    const tab = sanitizeTab(item as Partial<NotesTab>);
    out[tab.id] = tab;
  }
  return out;
}

/** 恢复时把"树里有、标签表里没有"的引用清掉，避免渲染出空标签。 */
function prune(tabs: Record<string, NotesTab>, layout: LayoutNode): LayoutNode {
  const cleaned = mapLeaves(layout, (leaf) => {
    const ids = leaf.tabs.filter((id) => tabs[id] !== undefined);
    const active =
      leaf.active !== null && tabs[leaf.active] !== undefined ? leaf.active : (ids[0] ?? null);
    return { ...leaf, tabs: ids, active };
  });
  return normalize(cleaned) ?? createLeaf(newId("leaf"));
}

function restore(raw: Partial<NotesWorkspace>): NotesWorkspace {
  const tabs = parseTabs(raw.tabs);
  const parsed = normalize(parseNode(raw.layout)) ?? createLeaf(newId("leaf"));
  const layout = prune(tabs, parsed);
  const leaves = collectLeaves(layout);
  const activeLeaf = leaves.some((leaf) => leaf.id === raw.activeLeaf)
    ? (raw.activeLeaf as string)
    : (leaves[0]?.id ?? "");

  // 树里不再引用的标签没有存在的理由：留着只会让会话越来越胖
  const used = new Set(leaves.flatMap((leaf) => leaf.tabs));
  for (const id of Object.keys(tabs)) {
    if (!used.has(id)) delete tabs[id];
  }

  return {
    version: 1,
    vault: typeof raw.vault === "string" ? raw.vault : null,
    layout,
    tabs,
    activeLeaf,
    left: { open: true, width: 268, view: "files", ...raw.left },
    right: { open: false, width: 300, view: "backlinks", ...raw.right },
    preview: { open: true, width: 380, height: 260, ...raw.preview },
    ribbon: raw.ribbon ?? "files",
    statusBar: raw.statusBar !== false,
  };
}

interface LegacyTab {
  id?: string;
  path?: string | null;
  text?: string;
  scroll?: number;
  view?: string;
}

function migrateLegacy(): NotesWorkspace | null {
  const raw = window.localStorage.getItem(LEGACY_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as {
      notes?: { root?: string | null; tabs?: LegacyTab[]; activeTab?: string };
    };
    const legacy = parsed.notes;
    if (!legacy || !Array.isArray(legacy.tabs) || legacy.tabs.length === 0) return null;

    const tabs: Record<string, NotesTab> = {};
    const ids: string[] = [];
    for (const item of legacy.tabs) {
      const tab = sanitizeTab({
        ...item,
        mode: item.view === "source" ? "source" : "live",
      } as Partial<NotesTab>);
      tabs[tab.id] = tab;
      ids.push(tab.id);
    }

    const leaf = createLeaf(newId("leaf"), ids, ids[0] ?? null);
    return {
      ...blankWorkspace(),
      vault: typeof legacy.root === "string" ? legacy.root : null,
      layout: leaf,
      tabs,
      activeLeaf: leaf.id,
    };
  } catch {
    return null;
  }
}

function load(): NotesWorkspace {
  const raw = window.localStorage.getItem(KEY);
  if (raw) {
    try {
      return restore(JSON.parse(raw) as Partial<NotesWorkspace>);
    } catch {
      // 载荷损坏：继续尝试旧会话，最后退回空白
    }
  }

  if (window.localStorage.getItem(MIGRATED_KEY) !== "1") {
    const legacy = migrateLegacy();
    if (legacy) {
      window.localStorage.setItem(MIGRATED_KEY, "1");
      return legacy;
    }
  }

  return blankWorkspace();
}

export const [workspace, setWorkspace] = createStore<NotesWorkspace>(load());

/** 从 store 里真正删掉标签记录。
 *
 *  不能写成 `const copy = { ...workspace.tabs }; delete copy[id]; setWorkspace("tabs", copy)`：
 *  Solid 的 setStore 对对象值是**合并**语义，少掉的键不会消失。记录会一直留着，
 *  之后 openNote 找到这条孤儿，activateTab 又因为它不属于任何叶子直接返回——
 *  表现就是"关过/删过的笔记再也打不开"。删除必须走 produce。 */
export function dropTabs(ids: string[]): void {
  if (ids.length === 0) return;
  setWorkspace(
    produce((state) => {
      for (const id of ids) delete state.tabs[id];
    }),
  );
}

/** 整棵布局树一次性替换。
 *
 *  写回前必须克隆成一批全新的对象。Solid 的 store 用对象身份缓存代理，把树里的
 *  节点搬到新位置（分屏就是"把目标叶子塞进新的 split"）时，旧代理的 $NODE 仍指在
 *  原路径上，于是读到的是新值——`split.first` 会解析成 split 自己，findLeaf 无限递归。
 *  叶子最多 4 个，整棵复制一遍比排查这类自我引用便宜得多。 */
export function setLayout(next: LayoutNode): void {
  setWorkspace("layout", cloneTree(next));
}

function cloneTree(node: LayoutNode): LayoutNode {
  if (isLeaf(node)) {
    return { kind: "leaf", id: node.id, tabs: [...node.tabs], active: node.active };
  }
  return {
    kind: "split",
    id: node.id,
    dir: node.dir,
    ratio: node.ratio,
    first: cloneTree(node.first),
    second: cloneTree(node.second),
  };
}

let timer: number | undefined;
let lastPayload = "";

/** 干净标签不存正文：1 万篇的正文序列化进 localStorage 会直接吃穿配额，
 *  也会让每次切换标签都付一次整份 JSON 的代价。 */
function slim(): NotesWorkspace {
  const tabs: Record<string, NotesTab> = {};
  for (const [id, tab] of Object.entries(workspace.tabs)) {
    tabs[id] = tab.dirty ? tab : { ...tab, text: "", saved: "", stale: tab.path !== null };
  }
  return {
    version: 1,
    vault: workspace.vault,
    layout: workspace.layout,
    tabs,
    activeLeaf: workspace.activeLeaf,
    left: workspace.left,
    right: workspace.right,
    preview: workspace.preview,
    ribbon: workspace.ribbon,
    statusBar: workspace.statusBar,
  };
}

export function persistNow(): void {
  window.clearTimeout(timer);
  timer = undefined;

  let payload: string;
  try {
    payload = JSON.stringify(slim());
  } catch {
    return;
  }
  if (payload === lastPayload) return;

  try {
    window.localStorage.setItem(KEY, payload);
    lastPayload = payload;
  } catch {
    // 配额不足时放弃持久化，内存中的会话仍然有效
  }
}

export function schedulePersist(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(persistNow, 350);
}

export function vaultName(): string | null {
  const root = workspace.vault;
  if (!root) return null;
  const parts = root.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? root;
}
