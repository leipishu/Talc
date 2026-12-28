import {
  MAX_LEAVES,
  collectLeaves,
  createLeaf,
  findLeaf,
  findLeafContaining,
  moveTabInTree,
  neighborOf,
  removeLeaf,
  splitTabInTree,
  updateLeaf,
} from "../../layout/layoutTree";
import type { LeafNode, SplitSide } from "../../layout/layoutTree";
import { immersive } from "../../app/immersive";
import { dropState, dropView, retireState } from "../editor/cache";
import { samePath } from "../../app/paths";
import { notesConfig } from "./config";
import { mark } from "../../perf/marks";
import { relativeOf } from "../fs";
import { pushRecent } from "./bookmarks";
import type { MessageKey } from "../../i18n";
import type { NotesTab, NotesTabKind } from "./types";
import {
  dropTabs,
  newId,
  sanitizeTab,
  schedulePersist,
  setLayout,
  setWorkspace,
  workspace,
} from "./workspace";

/** 与博客共用同一套路径比较：Windows 大小写与分隔符差异都算同一个文件。 */
export { samePath } from "../../app/paths";

export function leafOfTab(tabId: string): LeafNode | null {
  return findLeafContaining(workspace.layout, tabId);
}

export function activeLeaf(): LeafNode | null {
  return findLeaf(workspace.layout, workspace.activeLeaf);
}

export function activeTab(): NotesTab | null {
  const leaf = activeLeaf();
  if (!leaf || !leaf.active) return null;
  return workspace.tabs[leaf.active] ?? null;
}

/** 已经开着：正文以刚读到的磁盘内容为准，然后切过去。
 *
 *  会话恢复出来的标签可能只存了路径（stale），也可能指向一个在外面被删掉又
 *  重建过的文件；有未保存改动时不动它——用户的字比磁盘新。 */
function reuseTab(existing: NotesTab, path: string, text: string, encoding: string): void {
  if (!existing.dirty && (existing.text !== text || existing.stale || existing.external)) {
    setWorkspace("tabs", existing.id, {
      path,
      text,
      encoding,
      saved: text,
      dirty: false,
      stale: false,
      external: false,
    });
    if (existing.text !== text) {
      // 缓存状态还停在旧正文（甚至空文档）：丢掉它，再推进已经挂载的编辑器。
      // 少了这一步，点一个"已经开着"的文件会什么都不变，看起来像没加载。
      dropState(existing.id);
      // 重载模块按需加载，避免把 @codemirror/state 带进笔记首屏静态闭包
      void import("../editor/reload").then(({ applyDiskText }) => applyDiskText(existing.id, text));
    }
  }
  activateTab(existing.id);
}

/** 开标签的完整参数。`openNote` 只有五个位置参数，再加一个就会过 lint 的
 *  `max-params`；内部实现改成对象，两个入口各自保持窄签名。 */
interface OpenOptions {
  leafId?: string;
  force?: boolean;
  encoding?: string;
  kind?: NotesTabKind;
}

export function openNote(
  path: string,
  text: string,
  leafId?: string,
  force = false,
  encoding = "utf-8",
): void {
  openTab(path, text, { leafId, force, encoding });
}

/** 打开一张图片：没有正文，标签只负责把它画出来。 */
export function openImage(path: string, leafId?: string, force = false): void {
  openTab(path, "", { leafId, force, kind: "image" });
}

function openTab(path: string, text: string, options: OpenOptions): void {
  const { leafId, force = false, encoding = "utf-8", kind = "note" } = options;
  const root = workspace.vault;
  // 最近列表存相对路径：面板里不必显示一长串盘符，库整体搬走也还能用
  if (root) pushRecent(relativeOf(root, path));
  const existing = Object.values(workspace.tabs).find((tab) => samePath(tab.path, path));
  // 记录在、但没有任何叶子挂着它：旧版本留下的孤儿。直接丢掉，下面按新标签重开，
  // 否则 activateTab 会因为它不属于任何叶子而原地返回，文件就打不开了。
  if (existing && !leafOfTab(existing.id)) dropTabs([existing.id]);

  // 分屏时同一篇要能在两个窗格里各开一份：force 跳过"已经开着就切过去"
  if (!force && existing && leafOfTab(existing.id)) {
    reuseTab(existing, path, text, encoding);
    return;
  }

  const target = leafId ? findLeaf(workspace.layout, leafId) : activeLeaf();
  const leaf = target ?? collectLeaves(workspace.layout)[0];
  if (!leaf) return;

  // 正文是刚读回来的：不必再标成"欠补读"，否则会被补读链路再读一遍
  const tab = {
    ...sanitizeTab({ id: newId("tab"), path, text, kind, lastActive: Date.now() }),
    mode: notesConfig().notesView,
    encoding,
    stale: false,
  };
  setWorkspace("tabs", tab.id, tab);
  setLayout(
    updateLeaf(workspace.layout, leaf.id, (item) => ({
      ...item,
      tabs: [...item.tabs, tab.id],
      active: tab.id,
    })),
  );
  setWorkspace("activeLeaf", leaf.id);
  schedulePersist();
}

export function activateTab(tabId: string): void {
  mark("notes:tab-start");
  const leaf = leafOfTab(tabId);
  if (!leaf) return;

  if (workspace.activeLeaf !== leaf.id) setWorkspace("activeLeaf", leaf.id);
  if (leaf.active !== tabId) {
    setLayout(updateLeaf(workspace.layout, leaf.id, (item) => ({ ...item, active: tabId })));
  }
  setWorkspace("tabs", tabId, "lastActive", Date.now());
  schedulePersist();
}

export interface CloseTabOptions {
  /** 默认 true：脏标签先写盘成功再关；文件已被移进回收站等场景传 false（写回会造出原路径新文件）。 */
  save?: boolean;
}

/** 关闭前的落盘由 `io.ts` 注册，避免 store 反向 import io 形成环。返回 false 表示写盘失败、不关。 */
type CloseTabSaver = (tabId: string) => Promise<boolean>;
let closeSaver: CloseTabSaver | null = null;
const closing = new Set<string>();

export function registerCloseTabSaver(saver: CloseTabSaver): void {
  closeSaver = saver;
}

/** 关掉后台标签时不要把焦点抢走：原活动标签还在就保持不动。 */
function activeAfterClose(leaf: LeafNode, rest: string[], closedIndex: number): string | null {
  if (leaf.active && rest.includes(leaf.active)) return leaf.active;
  return rest[Math.min(closedIndex, rest.length - 1)] ?? null;
}

function closeTabNow(tabId: string): void {
  const leaf = leafOfTab(tabId);
  if (!leaf) return;

  const index = leaf.tabs.indexOf(tabId);
  const rest = leaf.tabs.filter((id) => id !== tabId);
  const nextActive = activeAfterClose(leaf, rest, index);

  dropTabs([tabId]);
  retireState(tabId);

  if (rest.length > 0) {
    setLayout(
      updateLeaf(workspace.layout, leaf.id, (item) => ({
        ...item,
        tabs: rest,
        active: nextActive,
      })),
    );
    schedulePersist();
    return;
  }

  // 叶子空了：整栏移除，焦点交给几何上最近的邻居
  const fallback =
    neighborOf(workspace.layout, leaf.id, "right") ??
    neighborOf(workspace.layout, leaf.id, "left") ??
    neighborOf(workspace.layout, leaf.id, "down") ??
    neighborOf(workspace.layout, leaf.id, "up");

  const pruned = removeLeaf(workspace.layout, leaf.id);
  const layout = pruned ?? createLeaf(newId("leaf"));
  setLayout(layout);
  if (workspace.activeLeaf === leaf.id) {
    const leaves = collectLeaves(layout);
    setWorkspace("activeLeaf", fallback ?? leaves[0]?.id ?? "");
  }
  schedulePersist();
  // 等 Solid 卸载这一栏（`EditorSession.destroy` 已把 DOM 摘掉）后再销毁叶子级缓存视图
  const goneLeafId = leaf.id;
  queueMicrotask(() => dropView(goneLeafId));
}

export function closeTab(tabId: string, options: CloseTabOptions = {}): Promise<void> {
  if (!leafOfTab(tabId) || closing.has(tabId)) return Promise.resolve();
  const tab = workspace.tabs[tabId];
  const saver = closeSaver;
  const dirtyNote = Boolean(tab?.dirty && tab.path && !tab.stale);
  if (options.save === false || !dirtyNote || !saver) {
    closeTabNow(tabId);
    return Promise.resolve();
  }

  closing.add(tabId);
  return saver(tabId)
    .then((saved) => {
      if (saved) closeTabNow(tabId);
    })
    .finally(() => {
      closing.delete(tabId);
    });
}

export function closeActiveTab(): Promise<void> {
  const leaf = activeLeaf();
  if (!leaf || !leaf.active) return Promise.resolve();
  return closeTab(leaf.active);
}

/** 关掉同一栏里的其它标签（右键菜单）。脏标签在后台写盘后逐个关闭，目标标签保持激活。 */
export function closeOthers(tabId: string): Promise<void> {
  const leaf = leafOfTab(tabId);
  if (!leaf) return Promise.resolve();
  const jobs: Promise<void>[] = [];
  for (const id of [...leaf.tabs]) {
    if (id !== tabId) jobs.push(closeTab(id));
  }
  activateTab(tabId);
  return Promise.all(jobs).then(() => undefined);
}

/** 关掉同一栏里排在它右边的标签（右键菜单）。 */
export function closeRight(tabId: string): Promise<void> {
  const leaf = leafOfTab(tabId);
  if (!leaf) return Promise.resolve();
  const at = leaf.tabs.indexOf(tabId);
  if (at < 0) return Promise.resolve();
  const jobs: Promise<void>[] = [];
  for (const id of [...leaf.tabs.slice(at + 1)]) jobs.push(closeTab(id));
  activateTab(tabId);
  return Promise.all(jobs).then(() => undefined);
}

/** 把标签搬到某个叶子的第 `index` 位（组内换位、跨组搬运都走这里）。
 *  树上的搬运是纯函数（`moveTabInTree`），这里只负责落进 store 与持久化。 */
export function moveTab(tabId: string, leafId: string, index: number): boolean {
  const moved = moveTabInTree(workspace.layout, tabId, leafId, index);
  if (!moved) return false;
  setLayout(moved.layout);
  setWorkspace("activeLeaf", moved.leafId);
  setWorkspace("tabs", tabId, "lastActive", Date.now());
  schedulePersist();
  return true;
}

/** 拖到某个叶子的边缘：把那一栏一分为二，标签落进新栏。
 *  做不成（到上限 / 同一栏只有这一篇）时返回 false，调用方退回"搬进那一栏"。 */
export function splitWith(tabId: string, leafId: string, side: SplitSide): boolean {
  if (collectLeaves(workspace.layout).length >= (immersive() ? 2 : MAX_LEAVES)) return false;
  const moved = splitTabInTree(workspace.layout, tabId, leafId, side, newId("leaf"));
  if (!moved) return false;
  setLayout(moved.layout);
  setWorkspace("activeLeaf", moved.leafId);
  setWorkspace("tabs", tabId, "lastActive", Date.now());
  schedulePersist();
  return true;
}

export function cycleTab(step: 1 | -1): void {
  const leaf = activeLeaf();
  if (!leaf || leaf.tabs.length < 2) return;
  const index = leaf.active ? leaf.tabs.indexOf(leaf.active) : -1;
  const next = leaf.tabs[(index + step + leaf.tabs.length) % leaf.tabs.length];
  if (next) activateTab(next);
}

export function updateTabText(tabId: string, text: string): void {
  const tab = workspace.tabs[tabId];
  if (!tab || tab.text === text) return;
  setWorkspace("tabs", tabId, { text, dirty: text !== tab.saved });
  schedulePersist();
}

export function setTabSaved(tabId: string, text: string, path?: string): void {
  if (!workspace.tabs[tabId]) return;
  setWorkspace("tabs", tabId, {
    text,
    saved: text,
    dirty: false,
    stale: false,
    external: false,
    ...(path ? { path } : {}),
  });
  schedulePersist();
}

export function setTabMode(tabId: string, mode: NotesTab["mode"]): void {
  if (!workspace.tabs[tabId]) return;
  setWorkspace("tabs", tabId, "mode", mode);
  schedulePersist();
}

export function setTabScroll(tabId: string, scroll: number): void {
  if (!workspace.tabs[tabId]) return;
  setWorkspace("tabs", tabId, "scroll", scroll);
}

export function setTabCursor(tabId: string, anchor: number, head: number): void {
  if (!workspace.tabs[tabId]) return;
  setWorkspace("tabs", tabId, "cursor", { anchor, head });
}

/** Ctrl+E：直观 → 混合 → 源码 → 直观。三档循环比两档切换更容易记住，
 *  也让"混合"这个中间态有个自然入口。 */
const MODE_CYCLE: NotesTab["mode"][] = ["wysiwyg", "hybrid", "source"];

export function toggleTabMode(tabId: string): void {
  const tab = workspace.tabs[tabId];
  if (!tab) return;
  const at = MODE_CYCLE.indexOf(tab.mode);
  setTabMode(tabId, MODE_CYCLE[(at + 1) % MODE_CYCLE.length] ?? "wysiwyg");
}

/** 三档视图的固定顺序与文案：顶栏那组与栏内那组共用一份，两边不再各写一套。 */
export const NOTES_VIEWS: readonly { id: NotesTab["mode"]; label: MessageKey }[] = [
  { id: "wysiwyg", label: "mode.wysiwyg" },
  { id: "hybrid", label: "mode.hybrid" },
  { id: "source", label: "mode.source" },
];

/** 顶栏的视图切换：一次改**所有**窗格。
 *
 *  分屏之后顶栏不再代表"当前这一栏"，所以它改全部；单栏的开关在各栏标签条上。
 *  没显示在窗格里的笔记也一起改——它们迟早会被切出来，留着旧的一档会让
 *  "全部切到源码"变成半句话。 */
export function setModeAll(mode: NotesTab["mode"]): void {
  for (const tab of Object.values(workspace.tabs)) {
    if (tab.mode !== mode) setWorkspace("tabs", tab.id, "mode", mode);
  }
  schedulePersist();
}
