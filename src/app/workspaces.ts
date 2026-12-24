import { createStore } from "solid-js/store";
import type { ModeId } from "./modes/types";
import { baseName } from "./paths";

/** 启动台上的一个工作区：博客仓库、笔记库，或简单模式里的那一篇文件。
 *
 *  历史只记「打开过哪些根」，不记标签页。标签仍由各模式的会话保存；
 *  博客与笔记换根会清空该模式的标签（`modes/root.resetRoot`）：一组标签只对
 *  一棵树有意义；简单模式按文件记，标签跨目录保留。启动台不复制第二套会话模型。
 *
 *  简单模式的单位是文件：条目里的 `root` 就是那一篇的绝对路径，`name` 是文件名。
 *  它的会话 `root` 只是文件的父目录（相对图片按它解析），不是"工作区"。 */
export interface WorkspaceEntry {
  mode: ModeId;
  root: string;
  /** 目录名，仅用于展示；用户改不动它，路径才是身份 */
  name: string;
  lastUsed: number;
  /** 置顶只影响排序与淘汰，不会让文件系统里的东西有任何变化 */
  pinned: boolean;
  /** 上次停在哪一篇（绝对路径），用于「继续写」那一行 */
  lastDoc: string;
  tabs: number;
}

const KEY = "talc.workspaces.v1";
/** 与页脚提示保持一致：置顶的不参与淘汰。 */
const MAX = 12;

/** 同一个目录可能以 `D://a` 或 `D:/a` 进来：身份按归一化路径算，避免同一仓库两条历史。 */
function normalizeRoot(root: string): string {
  const slashed = root.replace(/\\/g, "/");
  // UNC 的 `//server/share` 要保留双斜杠，其余重复斜杠折叠掉
  const prefix = slashed.startsWith("//") ? "//" : "";
  const rest = slashed.slice(prefix.length).replace(/\/+/g, "/").replace(/\/+$/, "");
  return prefix + rest;
}

/** 工作区身份：`模式|归一化根`。工作区列表与写作活动统计共用这一口径。 */
export function workspaceId(mode: ModeId, root: string): string {
  return `${mode}|${normalizeRoot(root)}`;
}

export function workspaceKey(entry: WorkspaceEntry): string {
  return workspaceId(entry.mode, entry.root);
}

/** 历史条目的身份：博客与笔记记根目录，简单模式记那一篇文件。
 *  写历史时统一走这里，三处调用点不会各自记错一层。 */
export function historyOf(mode: ModeId, root: string | null, doc: string | null): string | null {
  return mode === "simple" ? doc || null : root;
}

const DOC_EXT = /\.(?:md|markdown|mdx|txt)$/i;

/** 简单模式的老条目记的是文件夹：就地折算成它上次停留的那一篇。
 *  没有文件可开的条目直接丢掉——点开也只会在文件树上撞一次错。 */
function simpleFile(entry: WorkspaceEntry): WorkspaceEntry | null {
  if (entry.mode !== "simple") return entry;
  const doc = DOC_EXT.test(entry.root)
    ? entry.root
    : DOC_EXT.test(entry.lastDoc)
      ? entry.lastDoc
      : "";
  if (!doc) return null;
  return { ...entry, root: doc, name: baseName(doc), lastDoc: doc, tabs: 1 };
}

function isMode(value: unknown): value is ModeId {
  return value === "blog" || value === "notes" || value === "simple";
}

function parse(raw: unknown): WorkspaceEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WorkspaceEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (!isMode(row.mode) || typeof row.root !== "string" || !row.root) continue;
    const entry = simpleFile({
      mode: row.mode,
      root: row.root,
      name: typeof row.name === "string" && row.name ? row.name : baseName(row.root),
      lastUsed: typeof row.lastUsed === "number" ? row.lastUsed : 0,
      pinned: row.pinned === true,
      lastDoc: typeof row.lastDoc === "string" ? row.lastDoc : "",
      tabs: typeof row.tabs === "number" ? row.tabs : 0,
    });
    if (entry) out.push(entry);
  }
  return out;
}

function write(items: WorkspaceEntry[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // 配额不足时放弃持久化，内存中的列表仍然有效
  }
}

function readStored(): WorkspaceEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw !== null) return parse(JSON.parse(raw));
  } catch {
    // 坏数据从空列表起步，不阻塞启动
  }
  return [];
}

/** 超出上限时淘汰最久未用且未置顶的条目。 */
function trim(items: WorkspaceEntry[]): WorkspaceEntry[] {
  if (items.length <= MAX) return items;
  const droppable = [...items]
    .sort((a, b) => Number(a.pinned) - Number(b.pinned) || a.lastUsed - b.lastUsed)
    .slice(0, items.length - MAX);
  const drop = new Set(droppable.map(workspaceKey));
  return items.filter((entry) => !drop.has(workspaceKey(entry)));
}

const [state, setState] = createStore<{ items: WorkspaceEntry[] }>({ items: readStored() });

/** 只读列表：启动台、设置页都从这里取，排序交给调用方。 */
export function workspaces(): WorkspaceEntry[] {
  return state.items;
}

function commit(items: WorkspaceEntry[]): void {
  const next = trim(items);
  setState("items", next);
  write(next);
}

/** 记一次「用过这个根」。信息缺省时保留旧值，避免打开文件把标签数抹掉。 */
export function recordWorkspace(
  mode: ModeId,
  root: string | null | undefined,
  info: { lastDoc?: string; tabs?: number } = {},
): void {
  if (!root) return;
  const existing = state.items.find(
    (entry) => entry.mode === mode && normalizeRoot(entry.root) === normalizeRoot(root),
  );
  const next: WorkspaceEntry = {
    mode,
    root,
    name: existing?.name ?? baseName(root),
    lastUsed: Date.now(),
    pinned: existing?.pinned ?? false,
    lastDoc: info.lastDoc ?? existing?.lastDoc ?? "",
    tabs: info.tabs ?? existing?.tabs ?? 0,
  };
  commit([
    next,
    ...state.items.filter(
      (entry) => entry.mode !== mode || normalizeRoot(entry.root) !== normalizeRoot(root),
    ),
  ]);
}

/** 返回切换后的状态，调用方据此决定提示文案。 */
export function togglePin(mode: ModeId, root: string): boolean {
  const existing = state.items.find(
    (entry) => entry.mode === mode && normalizeRoot(entry.root) === normalizeRoot(root),
  );
  if (!existing) return false;
  const pinned = !existing.pinned;
  commit(
    state.items.map((entry) =>
      entry.mode === mode && entry.root === root ? { ...entry, pinned } : entry,
    ),
  );
  return pinned;
}

/** 只从历史里移除，不碰磁盘。下次重新打开这个目录会再出现。 */
export function forgetWorkspace(mode: ModeId, root: string): void {
  commit(
    state.items.filter(
      (entry) => entry.mode !== mode || normalizeRoot(entry.root) !== normalizeRoot(root),
    ),
  );
}

/** 第一次升级：种子块按需下载，只跑一次；用户删掉的条目不会在下次启动时复活。 */
function seedIfMissing(): void {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return;
  }
  if (raw !== null) return;
  void import("./workspaceSeed").then(({ seedWorkspaces }) => {
    const existing = new Set(state.items.map(workspaceKey));
    const add = seedWorkspaces().filter((entry) => !existing.has(workspaceKey(entry)));
    if (add.length > 0) commit([...state.items, ...add]);
    else if (state.items.length === 0) write([]);
  });
}

seedIfMissing();
