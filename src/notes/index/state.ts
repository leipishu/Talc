import { listen } from "@tauri-apps/api/event";
import { createSignal } from "solid-js";
import { isDesktop } from "../../ipc";
import type { IndexEvent, IndexStatus, NoteBrief } from "../../ipc/notes";
import { bumpFs, setNoteCount } from "../store/status";
import { workspace } from "../store/workspace";
import { spanAsync } from "../../perf/marks";
import * as api from "./api";

/** 索引的全局状态。
 *
 *  只有三样东西值得跨面板共享：状态（状态栏用）、轻量列表（补全/快速切换用）、
 *  revision（面板据此重取数据）。搜索、反链、标签本身都是按需请求，
 *  不放进全局 store——放进来只会让每次键入都重新派生一遍。
 *
 *  桌面端由 `notes://index` 事件驱动；浏览器预览没有事件，改完文件调 `bumpIndex()`。 */

export const [indexStatus, setIndexStatus] = createSignal<IndexStatus | null>(null);
export const [briefs, setBriefs] = createSignal<NoteBrief[]>([]);
export const [indexRev, setIndexRev] = createSignal(0);
/** 轻量列表的版本号。列表是异步取回来的，索引 revision 不变它也可能刚到位；
 *  正文里的链接染色与补全都依赖它，需要一个单独的信号才知道"可以重算了"。 */
export const [briefsRev, setBriefsRev] = createSignal(0);

let knownPaths = new Set<string>();
let unlisten: (() => void) | undefined;
let pending: number | undefined;

async function refreshBriefs(): Promise<void> {
  const root = workspace.vault;
  if (!root) {
    setBriefs([]);
    setBriefsRev((value) => value + 1);
    setNoteCount(0);
    knownPaths = new Set();
    return;
  }
  try {
    const list = await api.loadBriefs(root);
    setBriefs(list);
    setBriefsRev((value) => value + 1);
    // 笔记总数以索引为准：文件树只在左栏是"文件"时才加载，
    // 用它的副作用当数据源，换个面板就会显示 0 篇。
    setNoteCount(list.length);
    const next = new Set(list.map((item) => item.path));
    // 文件集合变了才刷新文件树：正文改动也会发事件，跟着重建树太贵
    const changed =
      next.size !== knownPaths.size || [...next].some((path) => !knownPaths.has(path));
    knownPaths = next;
    if (changed) bumpFs();
  } catch {
    setBriefs([]);
    setBriefsRev((value) => value + 1);
  }
}

/** 打开库的索引。失败不阻塞编辑：面板会退化成空态，正文照常读写。 */
export async function openIndex(root: string): Promise<void> {
  try {
    const status = await spanAsync("notes:index-open", () => api.openIndex(root));
    setIndexStatus(status);
    setIndexRev(status.rev);
  } catch {
    setIndexStatus(null);
  }
  await refreshBriefs();
}

export async function rebuildIndex(): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  try {
    const status = await spanAsync("notes:index-rebuild", () => api.rebuildIndex(root));
    setIndexStatus(status);
    setIndexRev(status.rev);
    await refreshBriefs();
  } catch {
    setIndexStatus(null);
  }
}

/** 浏览器预览：改完文件手动叫一声，面板与补全会重取。 */
export function bumpIndex(): void {
  setIndexRev((value) => value + 1);
  void refreshBriefs();
}

export function closeIndex(): void {
  void api.closeIndex();
  setIndexStatus(null);
  setBriefs([]);
  knownPaths = new Set();
}

function scheduleBriefs(): void {
  window.clearTimeout(pending);
  pending = window.setTimeout(() => void refreshBriefs(), 200);
}

/** 订阅索引事件。只在桌面端调用一次（`NotesApp` 挂载时）。 */
export function useIndexEvents(): void {
  if (!isDesktop || unlisten) return;
  void listen<IndexEvent>("notes://index", (event) => {
    const payload = event.payload;
    setIndexRev(payload.rev);
    setIndexStatus((prev) =>
      prev
        ? { ...prev, rev: payload.rev, state: payload.state === "ready" ? "ready" : prev.state }
        : prev,
    );
    scheduleBriefs();
  }).then((off) => {
    unlisten = off;
  });
}

export function stopIndexEvents(): void {
  unlisten?.();
  unlisten = undefined;
}
