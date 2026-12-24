import { settings } from "../settings";
import { collectLeaves, mapLeaves } from "../../layout/layoutTree";
import type { LayoutNode } from "../../layout/layoutTree";
import { parentOf } from "../paths";
import { layoutFromLegacy, pruneEmptyLeaves, readLayout } from "./migrate";
import type { LegacySplit } from "./migrate";
import type { LeafId, ModeId, ModeSession, PreviewState, TabState, ViewMode } from "./types";

/** 会话载荷的键：v3 是当前格式，v2 只用于兜底读取。 */
export const SESSIONS_KEY = "talc.sessions.v3";
const LEGACY_KEY = "talc.sessions.v2";

/** 老版本留在 localStorage 里的字段：只用于迁移，不再写回。 */
export interface LegacySession extends Omit<Partial<ModeSession>, "layout"> {
  layout?: unknown;
  activeLeaf?: string;
  splitOpen?: boolean;
  splitSide?: LegacySplit["splitSide"];
  splitSize?: number;
  splitTab?: string;
  preview?: number;
  previewHeight?: number;
  previewOpen?: boolean;
  splitPreview?: number;
  splitPreviewHeight?: number;
  splitPreviewOpen?: boolean;
}

/** 预览栏的初始尺寸与开合：新叶子第一次出现时用它。 */
export function defaultPreview(): PreviewState {
  return { open: settings().editor.previewOpen, size: 380, height: 260 };
}

export function blank(): ModeSession {
  return {
    root: null,
    tabs: [],
    layout: { kind: "leaf", id: "main", tabs: [], active: null },
    activeLeaf: "main",
    activeTab: "",
    docPath: null,
    text: "",
    saved: "",
    dirty: false,
    view: settings().editor.defaultView,
    tool: "",
    panelOpen: true,
    aside: "",
    asideOpen: true,
    reload: 0,
    reloadTab: "",
    scroll: 0,
    previews: { main: defaultPreview() },
    external: false,
  };
}

export function tabOf(
  path: string | null,
  text: string,
  group: LeafId = "main",
  view?: ViewMode,
): TabState {
  return {
    id: newTabId(),
    path,
    text,
    saved: text,
    dirty: false,
    external: false,
    scroll: 0,
    group,
    view,
  };
}

function newTabId(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function project(tab: TabState | null) {
  return {
    docPath: tab?.path ?? null,
    text: tab?.text ?? "",
    saved: tab?.saved ?? "",
    dirty: false,
    external: false,
    scroll: tab?.scroll ?? 0,
  };
}

/** 只认这三种 kind：旧数据、手工改坏的记录都当普通标签处理。 */
function virtualOf(raw: Partial<TabState>): TabState["virtual"] {
  const value = raw.virtual;
  if (!value) return undefined;
  if (
    value.kind !== "console" &&
    value.kind !== "preview" &&
    value.kind !== "covers" &&
    value.kind !== "graph" &&
    value.kind !== "diff"
  ) {
    return undefined;
  }
  if (typeof value.key !== "string") return undefined;
  return { kind: value.kind, key: value.key };
}

function sanitizeTab(raw: Partial<TabState>): TabState {
  const text = raw.text ?? "";
  const path = raw.path ?? null;
  return {
    id: raw.id || newTabId(),
    path,
    text,
    // 老会话可能没存 saved：把恢复出来的文本当成已保存版本
    saved: raw.saved ?? text,
    dirty: false,
    external: false,
    scroll: raw.scroll ?? 0,
    group: typeof raw.group === "string" && raw.group ? raw.group : "main",
    view:
      raw.view === "source" || raw.view === "hybrid" || raw.view === "wysiwyg"
        ? raw.view
        : undefined,
    cursor: raw.cursor ?? null,
    virtual: virtualOf(raw),
    // 有路径却没有正文 = 干净标签只存了路径，挂载前要补读
    stale: raw.stale ?? (path !== null && text === ""),
  };
}

/** 迁移：单文档会话没有 tabs，按当前文档造一个。
 *  数组里混进 null / 字符串时先剔掉：一条坏记录不该让整个模式的标签消失。 */
function tabsFrom(item: LegacySession): TabState[] {
  const raw: unknown[] = Array.isArray(item.tabs) ? item.tabs : [];
  const tabs = raw
    .filter((tab): tab is Partial<TabState> => Boolean(tab) && typeof tab === "object")
    .map(sanitizeTab);
  if (tabs.length > 0) return tabs;
  if (item.docPath || item.text) return [tabOf(item.docPath ?? null, item.text ?? "")];
  return [];
}

/** 老会话里有没有副栏：标签归属是最可靠的证据，`splitOpen` 只是声明。 */
function legacySplit(item: LegacySession, tabs: TabState[]): LegacySplit {
  return {
    splitOpen: tabs.some((tab) => tab.group === "split"),
    splitSide: item.splitSide,
    splitSize: item.splitSize,
  };
}

/** 把标签与"选中项"回填到叶子里。
 *
 *  `group` 指向不存在的叶子（旧数据、坏数据、手工改过的布局）时一律并进第一个叶子，
 *  而不是丢标签——标签还在，用户点开就能看见，布局可以再分。 */
function fillLeaves(layout: LayoutNode, tabs: TabState[]): LayoutNode {
  const ids = new Set(collectLeaves(layout).map((leaf) => leaf.id));
  const first = collectLeaves(layout)[0]?.id ?? "main";
  for (const tab of tabs) if (!ids.has(tab.group)) tab.group = first;

  return mapLeaves(layout, (leaf) => {
    const own = tabs.filter((tab) => tab.group === leaf.id).map((tab) => tab.id);
    const active = leaf.active && own.includes(leaf.active) ? leaf.active : (own[0] ?? null);
    return { ...leaf, tabs: own, active };
  });
}

/** 恢复时用哪棵树：新格式读 `layout`，老格式按 `splitOpen` 折一次。 */
function pickLayout(item: LegacySession, tabs: TabState[]): LayoutNode {
  const stored = readLayout(item.layout);
  if (stored) return stored;
  return layoutFromLegacy(legacySplit(item, tabs));
}

/** 每叶的预览状态：新格式直接读；老会话只有两套（主栏 / 副栏），
 *  其余叶子沿用主栏那一套。 */
function previewsFrom(item: LegacySession, leafIds: LeafId[]): Record<LeafId, PreviewState> {
  const main = defaultPreview();
  const mainState: PreviewState = {
    open: item.previewOpen ?? main.open,
    size: item.preview ?? main.size,
    height: item.previewHeight ?? main.height,
  };
  const splitState: PreviewState = {
    open: item.splitPreviewOpen ?? mainState.open,
    size: item.splitPreview ?? mainState.size,
    height: item.splitPreviewHeight ?? mainState.height,
  };
  const stored = item.previews ?? {};
  const out: Record<LeafId, PreviewState> = {};
  for (const id of leafIds) out[id] = stored[id] ?? (id === "split" ? splitState : mainState);
  return out;
}

/** 焦点叶：记下来的那个还在就用它，否则退回"装着当前标签的那一叶"，再否则第一叶。 */
function focusedLeaf(layout: LayoutNode, item: LegacySession): { leafId: LeafId; tabId: string } {
  const leaves = collectLeaves(layout);
  const leaf =
    leaves.find((candidate) => candidate.id === item.activeLeaf) ??
    leaves.find((candidate) => candidate.tabs.includes(item.activeTab ?? "")) ??
    leaves[0];
  return { leafId: leaf?.id ?? "main", tabId: leaf?.active ?? "" };
}

export function restoreMode(item: LegacySession): ModeSession {
  const base = blank();
  // 旧版本只有 source / live，live 即现在的所见即所得
  const view = (item.view as string) === "live" ? "wysiwyg" : item.view;
  const tabs = tabsFrom(item);
  // 先回填再收空叶：反过来会把"副栏还没标签"当成空窗格删掉，两栏合成一栏
  const layout = pruneEmptyLeaves(fillLeaves(pickLayout(item, tabs), tabs));
  const focus = focusedLeaf(layout, item);
  const tab = tabs.find((candidate) => candidate.id === focus.tabId) ?? null;

  return {
    ...base,
    root: item.root ?? base.root,
    view: view ?? base.view,
    tool: item.tool ?? base.tool,
    panelOpen: item.panelOpen ?? base.panelOpen,
    aside: item.aside ?? base.aside,
    asideOpen: item.asideOpen ?? base.asideOpen,
    reload: item.reload ?? base.reload,
    reloadTab: item.reloadTab ?? base.reloadTab,
    tabs,
    layout,
    activeLeaf: focus.leafId,
    activeTab: tab?.id ?? "",
    previews: previewsFrom(
      item,
      collectLeaves(layout).map((leaf) => leaf.id),
    ),
    ...project(tab),
    dirty: false,
  };
}

/** 简单模式的根不是工作区，而是活动标签父目录的派生值；恢复时按活动标签校正，
 *  避免旧会话里存的 root 与当前文件对不上。 */
function withSimpleRoot(session: ModeSession): ModeSession {
  const active = session.tabs.find((tab) => tab.id === session.activeTab);
  if (!active?.path) return session;
  const root = parentOf(active.path);
  return root ? { ...session, root } : session;
}

/** 从 localStorage 恢复三个模式；一段载荷坏了只丢这个模式。 */
export function restore(): Record<ModeId, ModeSession> {
  const out = { blog: blank(), notes: blank(), simple: blank() } as Record<ModeId, ModeSession>;
  try {
    const raw =
      window.localStorage.getItem(SESSIONS_KEY) ?? window.localStorage.getItem(LEGACY_KEY);
    if (!raw) return out;
    const saved = JSON.parse(raw) as Partial<Record<ModeId, LegacySession>>;
    for (const id of ["blog", "notes", "simple"] as ModeId[]) {
      const item = saved[id];
      if (!item) continue;
      try {
        const restored = restoreMode(item);
        out[id] = id === "simple" ? withSimpleRoot(restored) : restored;
      } catch {
        out[id] = blank();
      }
    }
  } catch {
    // 载荷损坏时从干净状态起步，不阻塞启动
  }
  return out;
}
