import { createStore } from "solid-js/store";
import type { ModeId } from "./modes/types";

/** 启动台上的一个工作区：博客仓库、笔记库，或简单模式的普通文件夹。
 *
 *  历史只记「打开过哪些根」，不记标签页。标签仍由各模式的会话保存：
 *  换根之后沿用原会话（博客本来就允许编辑根目录以外的文件），
 *  启动台不复制第二套会话模型。 */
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

/** 迁移种子要读的两个键。这里只读字符串、不 import 对应模块：
 *  笔记整块是按需加载的，不能因为启动台把笔记拖进首屏。 */
const SESSIONS_KEY = "talc.sessions.v3";
const NOTES_KEY = "talc.notes.workspace.v1";

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function workspaceKey(entry: WorkspaceEntry): string {
  return `${entry.mode}|${entry.root}`;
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
    out.push({
      mode: row.mode,
      root: row.root,
      name: typeof row.name === "string" && row.name ? row.name : baseName(row.root),
      lastUsed: typeof row.lastUsed === "number" ? row.lastUsed : 0,
      pinned: row.pinned === true,
      lastDoc: typeof row.lastDoc === "string" ? row.lastDoc : "",
      tabs: typeof row.tabs === "number" ? row.tabs : 0,
    });
  }
  return out;
}

/** 第一次升级到带历史的版本：把当前两个模式的根与笔记库接过来。
 *  只在没有历史记录时执行，所以用户删掉的条目不会在下次启动时复活。 */
function seed(): WorkspaceEntry[] {
  const out: WorkspaceEntry[] = [];
  const now = Date.now();
  seedSessions(out, now);
  seedNotes(out, now);
  return out;
}

function seedSessions(out: WorkspaceEntry[], now: number): void {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SESSIONS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    for (const mode of ["blog", "simple"] as const) {
      const session = raw[mode] as
        { root?: unknown; tabs?: unknown; docPath?: unknown } | undefined;
      if (!session || typeof session.root !== "string" || !session.root) continue;
      out.push({
        mode,
        root: session.root,
        name: baseName(session.root),
        lastUsed: now - out.length * 60_000,
        pinned: false,
        lastDoc: typeof session.docPath === "string" ? session.docPath : "",
        tabs: Array.isArray(session.tabs) ? session.tabs.length : 0,
      });
    }
  } catch {
    // 坏数据就当没有：启动台可以空着，重建成本只是重新打开一次
  }
}

function seedNotes(out: WorkspaceEntry[], now: number): void {
  try {
    const raw = JSON.parse(window.localStorage.getItem(NOTES_KEY) ?? "null") as {
      vault?: unknown;
      tabs?: unknown;
    } | null;
    if (!raw || typeof raw.vault !== "string" || !raw.vault) return;
    out.push({
      mode: "notes",
      root: raw.vault,
      name: baseName(raw.vault),
      lastUsed: now - out.length * 60_000,
      pinned: false,
      lastDoc: "",
      tabs: raw.tabs && typeof raw.tabs === "object" ? Object.keys(raw.tabs).length : 0,
    });
  } catch {
    // 同上
  }
}

function write(items: WorkspaceEntry[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // 配额不足时放弃持久化，内存中的列表仍然有效
  }
}

function load(): WorkspaceEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw !== null) return parse(JSON.parse(raw));
  } catch {
    return [];
  }
  const seeded = seed();
  write(seeded);
  return seeded;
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

const [state, setState] = createStore<{ items: WorkspaceEntry[] }>({ items: load() });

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
  const existing = state.items.find((entry) => entry.mode === mode && entry.root === root);
  const next: WorkspaceEntry = {
    mode,
    root,
    name: existing?.name ?? baseName(root),
    lastUsed: Date.now(),
    pinned: existing?.pinned ?? false,
    lastDoc: info.lastDoc ?? existing?.lastDoc ?? "",
    tabs: info.tabs ?? existing?.tabs ?? 0,
  };
  commit([next, ...state.items.filter((entry) => entry.mode !== mode || entry.root !== root)]);
}

/** 返回切换后的状态，调用方据此决定提示文案。 */
export function togglePin(mode: ModeId, root: string): boolean {
  const existing = state.items.find((entry) => entry.mode === mode && entry.root === root);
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
  commit(state.items.filter((entry) => entry.mode !== mode || entry.root !== root));
}
