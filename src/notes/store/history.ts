import { createSignal } from "solid-js";

/** 前进 / 后退历史。记录的是"打开过哪一篇、停在第几行"，
 *  不是编辑器里的撤销栈——那是 CodeMirror 自己的事。 */

export interface HistoryEntry {
  path: string;
  line: number;
}

const LIMIT = 80;

const [back, setBack] = createSignal<HistoryEntry[]>([]);
const [forward, setForward] = createSignal<HistoryEntry[]>([]);
/** 由前进/后退自己触发的跳转不该再入栈，否则会在两篇之间来回堆。 */
let silent = false;

export const canGoBack = (): boolean => back().length > 0;
export const canGoForward = (): boolean => forward().length > 0;

export function pushHistory(entry: HistoryEntry): void {
  if (silent) return;
  setBack((list) => {
    const last = list[list.length - 1];
    if (last && last.path === entry.path) return list;
    return [...list, entry].slice(-LIMIT);
  });
  setForward([]);
}

/** 后退：弹出上一处，把**当前**这一处压进前进栈。
 *  把 `current` 传进来是必须的——栈顶存的是"从哪儿来"，不是"现在在哪"。 */
export function goBack(current: HistoryEntry | null): HistoryEntry | null {
  const list = back();
  const target = list[list.length - 1];
  if (!target) return null;
  setBack(list.slice(0, -1));
  if (current) setForward((next) => [...next, current].slice(-LIMIT));
  silent = true;
  return target;
}

export function goForward(current: HistoryEntry | null): HistoryEntry | null {
  const list = forward();
  const target = list[list.length - 1];
  if (!target) return null;
  setForward(list.slice(0, -1));
  if (current) setBack((next) => [...next, current].slice(-LIMIT));
  silent = true;
  return target;
}

/** 跳转完成后调用，让下一次真实导航重新入栈。 */
export function settleHistory(): void {
  silent = false;
}

export function clearHistory(): void {
  setBack([]);
  setForward([]);
  silent = false;
}
