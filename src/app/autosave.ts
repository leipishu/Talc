import { saveFile } from "./document";
import type { ModeId } from "./modes/types";

/** 博客模式的自动保存：停止输入一段时间后写盘，与笔记模式同一套语义。
 *
 *  定时器按**标签**登记，不按窗格、也不挂在组件上：
 *  - 按窗格会存错——定时器触发时焦点可能已经换到另一栏；
 *  - 挂在组件上会丢——切标签、切模式会卸载编辑器，攒着的那一次得照常落盘。
 *
 *  写盘本身走 `saveFile({ auto })`：静默、不写 lastmod、没有路径就放弃。
 *  延迟与开关都在设置里（`editor.blogAutosave` / `editor.autosaveDelayMs`）。 */

interface Pending {
  timer: number;
  modeId: ModeId;
  tabId: string;
}

const timers = new Map<string, Pending>();

function keyOf(id: ModeId, tabId: string): string {
  return `${id}:${tabId}`;
}

/** 登记一次待写盘。同一篇重复调用只保留最后一次（防抖）。 */
export function scheduleAutosave(id: ModeId, tabId: string, delay: number): void {
  if (!tabId) return;
  const key = keyOf(id, tabId);
  const prev = timers.get(key);
  if (prev !== undefined) window.clearTimeout(prev.timer);

  const timer = window.setTimeout(() => {
    timers.delete(key);
    void saveFile({ auto: true, modeId: id, tabId });
  }, delay);
  timers.set(key, { timer, modeId: id, tabId });
}

/** 取消某一标签待触发的自动保存（如显式保存已落盘后清掉防抖定时器）。 */
export function cancelAutosave(id: ModeId, tabId: string): void {
  const key = keyOf(id, tabId);
  const pending = timers.get(key);
  if (pending === undefined) return;
  window.clearTimeout(pending.timer);
  timers.delete(key);
}

/** 冲刷：切模式、失焦、关窗、页面被隐藏时调用。
 *  分屏里两栏都攒着改动时两篇都要写，所以这里是全量而不是"当前栏"。
 *  带上模式 id：冲刷往往发生在"已经切走"之后，只认当前模式就写不回去了。 */
export function flushAutosave(): void {
  if (timers.size === 0) return;
  const pending = [...timers.values()];
  timers.clear();
  for (const item of pending) {
    window.clearTimeout(item.timer);
    void saveFile({ auto: true, modeId: item.modeId, tabId: item.tabId });
  }
}
