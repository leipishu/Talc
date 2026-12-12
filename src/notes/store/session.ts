/** 会话的解析与恢复：localStorage 载荷 → `NotesWorkspace`。
 *
 *  这里只有纯函数：不碰 Solid store、不直接读 localStorage，载荷由调用方递进来。
 *  恢复流程最容易在"存量数据变过形"时出问题（坏 JSON、树与标签表交叉引用不一致、
 *  v3 旧会话），所以它单独成一个模块，好让单测逐条盯住这些降级路径。 */

import { collectLeaves, createLeaf, mapLeaves, normalize } from "../../layout/layoutTree";
import type { LayoutNode } from "../../layout/layoutTree";
import type { NotesTab, NotesTabKind, NotesWorkspace } from "./types";

export const WORKSPACE_KEY = "talc.notes.workspace.v1";
export const LEGACY_KEY = "talc.sessions.v3";
export const MIGRATED_KEY = "talc.notes.migrated.v1";

/** 只用到 `getItem` / `setItem`：生产里是 localStorage，测试里换成内存实现。 */
export interface SessionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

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

/** 老会话没有这个字段：一律按正文标签读。 */
function tabKind(raw: Partial<NotesTab>): NotesTabKind {
  return raw.kind === "image" ? "image" : "note";
}

export function sanitizeTab(raw: Partial<NotesTab>): NotesTab {
  const text = typeof raw.text === "string" ? raw.text : "";
  const path = typeof raw.path === "string" ? raw.path : null;
  const kind = tabKind(raw);
  return {
    id: typeof raw.id === "string" && raw.id !== "" ? raw.id : newId("tab"),
    path,
    kind,
    text,
    saved: typeof raw.saved === "string" ? raw.saved : text,
    dirty: false,
    // 有路径却没有正文 = 干净标签只存了路径，挂载前要补读。
    // 图片标签本来就没有正文，补读会把它当文本读成乱码。
    stale: kind === "note" && path !== null && text === "",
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

/** 把一份（可能残缺的）会话载荷修成可用的工作区。不抛异常：修不好就退回空白。 */
export function restore(raw: Partial<NotesWorkspace>): NotesWorkspace {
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

/** v3 旧会话（博客与笔记共用一套）里只留下笔记那部分。载荷不可用时返回 null。 */
export function migrateLegacy(raw: string | null): NotesWorkspace | null {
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

/** 读会话：新载荷 → 旧会话迁移（只迁一次）→ 空白。 */
export function loadWorkspace(storage: SessionStorage): NotesWorkspace {
  const raw = storage.getItem(WORKSPACE_KEY);
  if (raw) {
    try {
      return restore(JSON.parse(raw) as Partial<NotesWorkspace>);
    } catch {
      // 载荷损坏：继续尝试旧会话，最后退回空白
    }
  }

  if (storage.getItem(MIGRATED_KEY) !== "1") {
    const legacy = migrateLegacy(storage.getItem(LEGACY_KEY));
    if (legacy) {
      storage.setItem(MIGRATED_KEY, "1");
      return legacy;
    }
  }

  return blankWorkspace();
}
