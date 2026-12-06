import { createSignal } from "solid-js";
import { settings } from "../settings";
import { createStore } from "solid-js/store";
import { recordWorkspace } from "../workspaces";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  MODE_IDS,
  type ModeId,
  type ModeSession,
  type Pane,
  type Route,
  type TabState,
  type ViewMode,
} from "./types";

const KEY = "talc.sessions.v3";
const LEGACY_KEY = "talc.sessions.v2";

function newTabId(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function blank(): ModeSession {
  return {
    root: null,
    tabs: [],
    pane: "main",
    splitOpen: false,
    splitTab: "",
    splitSide: "right",
    splitSize: 420,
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
    preview: 380,
    previewHeight: 260,
    splitPreview: 380,
    splitPreviewHeight: 260,
    previewOpen: settings().editor.previewOpen,
    splitPreviewOpen: settings().editor.previewOpen,
    external: false,
  };
}

export function tabOf(
  path: string | null,
  text: string,
  group: Pane = "main",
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
    group: raw.group === "split" ? "split" : "main",
    view:
      raw.view === "source" || raw.view === "hybrid" || raw.view === "wysiwyg"
        ? raw.view
        : undefined,
    cursor: raw.cursor ?? null,
    // 有路径却没有正文 = 干净标签只存了路径，挂载前要补读
    stale: raw.stale ?? (path !== null && text === ""),
  };
}

/** 迁移：单文档会话没有 tabs，按当前文档造一个。
 *  数组里混进 null / 字符串时先剔掉：一条坏记录不该让整个模式的标签消失。 */
function tabsFrom(item: Partial<ModeSession>): TabState[] {
  const raw: unknown[] = Array.isArray(item.tabs) ? item.tabs : [];
  const tabs = raw
    .filter((tab): tab is Partial<TabState> => Boolean(tab) && typeof tab === "object")
    .map(sanitizeTab);
  if (tabs.length > 0) return tabs;
  if (item.docPath || item.text) return [tabOf(item.docPath ?? null, item.text ?? "")];
  return [];
}

/** 某一组里"选中的那一篇"：优先用记下来的 id，失效了就取第一项。 */
function pick(tabs: TabState[], group: Pane, id: string | undefined): TabState | null {
  const pool = tabs.filter((tab) => tab.group === group);
  return pool.find((tab) => tab.id === id) ?? pool[0] ?? null;
}

function restoreMode(item: Partial<ModeSession>): ModeSession {
  const base = blank();
  // 旧版本只有 source / live，live 即现在的所见即所得
  const view = (item.view as string) === "live" ? "wysiwyg" : item.view;
  const merged = { ...base, ...item, view: view ?? base.view };
  const tabs = tabsFrom(item);
  // 旧数据没有 group：splitTab 指的那一篇归到副栏
  const legacy = merged.splitTab ? tabs.find((tab) => tab.id === merged.splitTab) : undefined;
  if (legacy) legacy.group = "split";

  const active = pick(tabs, "main", merged.activeTab);
  const split = pick(tabs, "split", merged.splitTab);
  return {
    ...merged,
    tabs,
    activeTab: active?.id ?? "",
    splitTab: split?.id ?? "",
    // 没有副栏标签就不该有副栏：空窗格一律不恢复
    splitOpen: split !== null,
    pane: split && merged.pane === "split" ? "split" : "main",
    ...project(active),
    dirty: false,
  };
}

function restore(): Record<ModeId, ModeSession> {
  const out = { blog: blank(), notes: blank(), simple: blank() } as Record<ModeId, ModeSession>;
  try {
    const raw = window.localStorage.getItem(KEY) ?? window.localStorage.getItem(LEGACY_KEY);
    if (!raw) return out;
    const saved = JSON.parse(raw) as Partial<Record<ModeId, Partial<ModeSession>>>;
    for (const id of MODE_IDS) {
      const item = saved[id];
      if (!item) continue;
      // 一段载荷坏了只丢这个模式：不能让一个模式的脏数据把另外两个也清空
      try {
        out[id] = restoreMode(item);
      } catch {
        out[id] = blank();
      }
    }
  } catch {
    // 载荷损坏时从干净状态起步，不阻塞启动
  }
  return out;
}

const params = new URLSearchParams(window.location.search);

function startRoute(): Route {
  const asked = params.get("route");
  return asked === "blog" || asked === "notes" || asked === "simple" ? asked : "home";
}

export const [route, setRoute] = createSignal<Route>(startRoute());
export const [sessions, setSessions] = createStore<Record<ModeId, ModeSession>>(restore());

/** 每个标签一份 CM6 状态：撤销栈、光标、折叠都在里面。键是 `模式:标签`。 */
export const states = new Map<string, EditorState>();

/** 常驻视图缓存：一栏一个，键是 `模式:栏`。切模式只搬 DOM，不重建编辑器。 */
export const views = new Map<string, EditorView>();

export function docKey(id: ModeId, tabId: string = sessions[id].activeTab): string {
  return `${id}:${tabId}`;
}

export function currentMode(): ModeId | null {
  const now = route();
  return now === "home" ? null : now;
}

export function sessionOf(id: ModeId): ModeSession {
  return sessions[id];
}

export function activeTab(id: ModeId): TabState | null {
  return sessions[id].tabs.find((tab) => tab.id === sessions[id].activeTab) ?? null;
}

export function tabById(id: ModeId, tabId: string): TabState | null {
  return sessions[id].tabs.find((tab) => tab.id === tabId) ?? null;
}

/** 某一栏当前显示的标签 id。主栏就是会话投影指向的那个。 */
/** 某一栏的正文：只认这一栏自己的标签。
 *  这一栏空着就返回空串——绝不能退回主栏的投影，否则空窗格会显示成另一篇的内容。 */
export function paneText(id: ModeId, pane: Pane): string {
  const tab = sessions[id].tabs.find((item) => item.id === paneTab(id, pane));
  return tab ? tab.text : "";
}

/** 焦点栏的正文。侧栏里的大纲、检查、反链都跟着它走。 */
export function focusedText(id: ModeId): string {
  return paneText(id, focusPane(id));
}

/** 某一篇自己的滚动位置：副栏不能借用主栏的。 */
export function tabScroll(id: ModeId, tabId: string): number {
  return sessions[id].tabs.find((tab) => tab.id === tabId)?.scroll ?? 0;
}

export function paneTab(id: ModeId, pane: Pane): string {
  return pane === "split" ? sessions[id].splitTab : sessions[id].activeTab;
}

/** 某一栏当前该用哪种视图：以标签自己的为准，老会话没有就退回会话默认。
 *  与笔记的"每个标签各带一档"对齐——同一屏的两篇互不影响。 */
export function paneView(id: ModeId, pane: Pane): ViewMode {
  const tab = sessions[id].tabs.find((item) => item.id === paneTab(id, pane));
  return tab?.view ?? sessions[id].view;
}

/** 某一栏那一组标签，顺序即标签条顺序。 */
export function groupTabs(id: ModeId, pane: Pane): TabState[] {
  return sessions[id].tabs.filter((tab) => tab.group === pane);
}

/** 副栏是否存在。空窗格也算：用户可能正要在那边开新文件。 */
export function splitOpen(id: ModeId): boolean {
  return sessions[id].splitOpen;
}

/** 焦点在哪一栏；副栏不存在时一律算主栏。 */
export function focusPane(id: ModeId): Pane {
  return sessions[id].splitOpen && sessions[id].pane === "split" ? "split" : "main";
}

let persistTimer: number | undefined;
/** 上一次真正写进 localStorage 的载荷。序列化之后逐字节比对，
 *  内容没变就不写盘——光标移动、切模式这类动作不该产生磁盘写。 */
let lastPayload: string | null = null;

/** 正文每敲一个字都写盘太重，攒一会儿再落盘；仓库与文档路径必须立刻写。
 *  攒下来的这一次也放到浏览器空闲时做：序列化整份会话是纯 CPU 活，
 *  不能和输入、绘制抢主线程。 */
export function schedulePersist(): void {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => write(), { timeout: 1200 });
    } else {
      write();
    }
  }, 900);
}

/** 干净标签不存正文：磁盘才是真相。12 个 3000 行的标签序列化出来是 3MB，
 *  每次切标签、开文件都要把它整份写一遍 localStorage——那是白花的 15ms。
 *  未保存的标签必须原样留着，否则用户的改动会丢。 */
function slimSession(session: ModeSession): ModeSession {
  return {
    ...session,
    text: "",
    saved: "",
    tabs: session.tabs.map((tab) =>
      tab.dirty
        ? { ...tab, stale: false }
        : { ...tab, text: "", saved: "", stale: (tab.path ?? null) !== null },
    ),
  };
}

/** 笔记模式迁到 `talc.notes.workspace.v1` 之后，v3 里的 notes 段不再写入。
 *  迁移标记没置位时保持原样：用户可能还没打开过笔记模式，不能先把标签清掉。 */
function notesMigrated(): boolean {
  return window.localStorage.getItem("talc.notes.migrated.v1") === "1";
}

function write(): void {
  const out: Record<string, ModeSession> = {};
  for (const id of MODE_IDS) {
    out[id] = id === "notes" && notesMigrated() ? blank() : slimSession(sessions[id]);
  }

  let payload: string;
  try {
    payload = JSON.stringify(out);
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

/** 把当前标签的投影写回标签记录：切标签、关标签之前都得先做这一步，
 *  否则面板上的修改会留在会话里，标签一换就丢。 */
export function syncActiveTab(id: ModeId): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === sessions[id].activeTab);
  if (index < 0) return;
  setSessions(id, "tabs", index, {
    path: sessions[id].docPath,
    text: sessions[id].text,
    saved: sessions[id].saved,
    dirty: sessions[id].dirty,
    external: sessions[id].external,
    scroll: sessions[id].scroll,
  });
}

export function patch(id: ModeId, next: Partial<ModeSession>): void {
  setSessions(id, next);
  syncActiveTab(id);
  if (next.root !== undefined || next.docPath !== undefined) persist();
  else schedulePersist();
}

export function stateFor(key: string): EditorState | null {
  return states.get(key) ?? null;
}

export function saveState(key: string, state: EditorState): void {
  states.set(key, state);
}

export function dropState(key: string): void {
  states.delete(key);
}

/** 立刻落盘：切标签、存盘、关窗之前用。攒着的那一次一并取消，避免重复序列化。 */
export function persist(): void {
  window.clearTimeout(persistTimer);
  write();
}

export function enterRoute(next: Route): void {
  if (route() === next) return;
  persist();
  // 切走与切进各记一次：离开时把标签数与停在哪一篇带走，切进时刷新使用时间
  const from = currentMode();
  if (from) rememberRoot(from);
  if (next !== "home") rememberRoot(next);
  setRoute(next);
}

/** 把某个模式当前的根写进启动台的历史。没有根就不记，避免写入空条目。 */
function rememberRoot(id: ModeId): void {
  const session = sessions[id];
  if (!session.root) return;
  const active = session.tabs.find((tab) => tab.id === session.activeTab);
  recordWorkspace(id, session.root, {
    lastDoc: active?.path ?? session.docPath ?? "",
    tabs: session.tabs.length,
  });
}

/** 标签条上的文件名：只看路径最后一段，没有路径就当未命名。 */
export function tabName(tab: TabState): string {
  if (!tab.path) return "未命名.md";
  const parts = tab.path.split(/[\\/]/);
  return parts[parts.length - 1] || tab.path;
}
