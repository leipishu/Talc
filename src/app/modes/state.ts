import { createSignal } from "solid-js";
import { t } from "../../i18n";
import { createStore } from "solid-js/store";
import { recordWorkspace, historyOf } from "../workspaces";
import { warnPersistQuota } from "../persistQuota";
import { parentOf, samePath } from "../paths";
import { touchLru, trimLruPrefix } from "../lru";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { collectLeaves, findLeaf } from "../../layout/layoutTree";
import { blank, defaultPreview, restore, SESSIONS_KEY } from "./restore";
import {
  MODE_IDS,
  type LeafId,
  type ModeId,
  type ModeSession,
  type PreviewState,
  type Route,
  type TabState,
  type ViewMode,
  type VirtualKind,
} from "./types";

export { blank, tabOf } from "./restore";

const params = new URLSearchParams(window.location.search);

function startRoute(): Route {
  const asked = params.get("route");
  if (asked === "blog" || asked === "notes" || asked === "simple") return asked;
  const demo = params.get("demo");
  if (demo === "blog" || demo === "notes" || demo === "simple") return demo;
  return demo === "1" ? "notes" : "home";
}

export const [route, setRoute] = createSignal<Route>(startRoute());
export const [sessions, setSessions] = createStore<Record<ModeId, ModeSession>>(restore());

/** 每个标签一份 CM6 状态：撤销栈、光标、折叠都在里面。键是 `模式:标签`。
 *  按模式限量保留（LRU）：标签上限 12，全量常驻会让正文 rope 与撤销栈随标签数线性涨。
 *  被淘汰的状态切回该标签时按标签记录里的正文重建。 */
export const states = new Map<string, EditorState>();
const MAX_STATES_PER_MODE = 8;

/** 常驻视图缓存：一叶一个，键是 `模式:叶子`。切模式只搬 DOM，不重建编辑器。 */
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

/** 全部叶子 id，按树里的顺序（渲染与遍历都用它）。 */
export function leafIds(id: ModeId): LeafId[] {
  return collectLeaves(sessions[id].layout).map((leaf) => leaf.id);
}

/** 某一叶当前显示的标签 id。 */
export function paneTab(id: ModeId, leafId: LeafId): string {
  return findLeaf(sessions[id].layout, leafId)?.active ?? "";
}

/** 把某一叶的选中项写进会话投影：activeTab 与"当前标签"那几个字段一起换。
 *  面板、保存、状态栏只读投影，所以焦点一变就得走这一趟。
 *
 *  简单模式的根是"当前文件所在的目录"：切标签、换焦点时跟着活动标签走，
 *  相对图片回退、附件落点才不会落到上一篇的目录。没有路径的新文档不挪根。 */
export function projectLeaf(id: ModeId, leafId: LeafId): void {
  const tabId = paneTab(id, leafId);
  const tab = sessions[id].tabs.find((item) => item.id === tabId) ?? null;
  setSessions(id, {
    activeTab: tabId,
    docPath: tab?.path ?? null,
    text: tab?.text ?? "",
    saved: tab?.saved ?? "",
    dirty: tab?.dirty ?? false,
    external: tab?.external ?? false,
    scroll: tab?.scroll ?? 0,
  });
  syncSimpleRoot(id, tab);
}

/** 简单模式的根跟着活动标签走；没有路径的新文档不挪根。 */
function syncSimpleRoot(id: ModeId, tab: TabState | null): void {
  if (id !== "simple" || !tab?.path) return;
  const root = parentOf(tab.path);
  if (!root || sameDir(sessions[id].root, root)) return;
  setSessions(id, "root", root);
}

function sameDir(a: string | null, b: string): boolean {
  return samePath(a, b);
}

/** 某一叶的正文：只认这一叶自己的标签。
 *  这一叶空着就返回空串——绝不能退回主栏的投影，否则空窗格会显示成另一篇的内容。 */
export function paneText(id: ModeId, leafId: LeafId): string {
  const tab = sessions[id].tabs.find((item) => item.id === paneTab(id, leafId));
  return tab ? tab.text : "";
}

/** 焦点叶的正文。侧栏里的大纲、检查、反链都跟着它走。 */
export function focusedText(id: ModeId): string {
  return paneText(id, focusPane(id));
}

/** 某一篇自己的滚动位置：两栏不能互相借用。 */
export function tabScroll(id: ModeId, tabId: string): number {
  return sessions[id].tabs.find((tab) => tab.id === tabId)?.scroll ?? 0;
}

/** 某一叶当前该用哪种视图：以标签自己的为准，老会话没有就退回会话默认。
 *  与笔记的"每个标签各带一档"对齐——同一屏的两篇互不影响。 */
export function paneView(id: ModeId, leafId: LeafId): ViewMode {
  const tab = sessions[id].tabs.find((item) => item.id === paneTab(id, leafId));
  return tab?.view ?? sessions[id].view;
}

/** 某一叶那一组标签，顺序即标签条顺序（以布局树里的顺序为准）。 */
export function groupTabs(id: ModeId, leafId: LeafId): TabState[] {
  const leaf = findLeaf(sessions[id].layout, leafId);
  if (!leaf) return [];
  const tabs = sessions[id].tabs;
  return leaf.tabs
    .map((tabId) => tabs.find((tab) => tab.id === tabId))
    .filter((tab): tab is TabState => tab !== undefined);
}

/** 焦点在哪一叶；叶子被删掉之后一律算第一叶。 */
export function focusPane(id: ModeId): LeafId {
  const leaves = collectLeaves(sessions[id].layout);
  if (leaves.some((leaf) => leaf.id === sessions[id].activeLeaf)) return sessions[id].activeLeaf;
  return leaves[0]?.id ?? "main";
}

/** 某一叶的预览状态：没记录过就用默认值（老会话、新分屏）。 */
export function previewOf(id: ModeId, leafId: LeafId): PreviewState {
  return sessions[id].previews[leafId] ?? defaultPreview();
}

/** 改某一叶的预览尺寸 / 开合。两栏各拖各的，互不影响。 */
export function patchPreview(id: ModeId, leafId: LeafId, next: Partial<PreviewState>): void {
  setSessions(id, "previews", leafId, (prev) => ({ ...(prev ?? defaultPreview()), ...next }));
  schedulePersist();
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
    window.localStorage.setItem(SESSIONS_KEY, payload);
    lastPayload = payload;
  } catch {
    // 配额不足时放弃持久化，内存中的会话仍然有效；但要提醒用户草稿没进本地备份
    warnPersistQuota(t("toast.persistQuota"));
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
  const state = states.get(key);
  if (!state) return null;
  touchLru(states, key, state);
  return state;
}

export function saveState(key: string, state: EditorState): void {
  touchLru(states, key, state);
  const at = key.indexOf(":");
  const id = (at < 0 ? key : key.slice(0, at)) as ModeId;
  trimLruPrefix(states, `${id}:`, MAX_STATES_PER_MODE, `${id}:${sessions[id].activeTab}`);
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

/** 把某个模式当前的"打开对象"写进启动台的历史。
 *  博客与笔记记根目录；简单模式的单位是文件，记的是当前那一篇。
 *  没有可记的东西就不写，避免留下点开也没内容的空条目。 */
function rememberRoot(id: ModeId): void {
  const session = sessions[id];
  const active = session.tabs.find((tab) => tab.id === session.activeTab);
  const doc = active?.path ?? session.docPath ?? "";
  const target = historyOf(id, session.root, doc);
  if (!target) return;
  recordWorkspace(id, target, { lastDoc: doc, tabs: session.tabs.length });
}

/** 差异标签的标题，与 VS Code 一致：`文件 (旧哈希) ↔ 文件 (新哈希)`。
 *  key 形如 `新哈希|旧哈希|路径`；早期只有 `哈希|路径` 时只显示一侧哈希。 */
function diffTabName(key: string): string {
  const parts = key.split("|");
  const next = (parts[0] ?? "").slice(0, 7);
  const prev = parts.length >= 3 ? (parts[1] ?? "").slice(0, 7) : "";
  const path = (parts.length >= 3 ? parts.slice(2).join("|") : (parts[1] ?? "")) || "";
  const name = path.split("/").pop() || t("git.diff");
  if (!prev) return next ? `${name} (${next})` : name;
  return `${name} (${prev}) ↔ ${name} (${next})`;
}

/** 标签条上的文件名：只看路径最后一段，没有路径就当未命名。 */
export function tabName(tab: TabState): string {
  // 虚拟标签没有文件名，标题按种类走文案
  if (tab.virtual) {
    if (tab.virtual.kind === "diff") return diffTabName(tab.virtual.key);
    const title =
      tab.virtual.kind === "console"
        ? "console.title"
        : tab.virtual.kind === "preview"
          ? "preview.title"
          : tab.virtual.kind === "covers"
            ? "covers.title"
            : "git.graph";
    return t(title);
  }
  if (!tab.path) return "未命名.md";
  const parts = tab.path.split(/[\\/]/);
  return parts[parts.length - 1] || tab.path;
}

/** 某一栏当前标签是不是虚拟标签。保存、属性条、视图切换都要先问这一句。 */
export function tabVirtual(id: ModeId, leafId: LeafId): { kind: VirtualKind; key: string } | null {
  const tabId = paneTab(id, leafId);
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  return tab?.virtual ?? null;
}

/** 指定标签是不是虚拟的。 */
export function isVirtualTab(id: ModeId, tabId: string): boolean {
  return sessions[id].tabs.some((item) => item.id === tabId && item.virtual);
}
