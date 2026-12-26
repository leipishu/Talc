import { createSignal } from "solid-js";
import type { ModeId } from "./modes/types";

/** 关闭确认的状态与纯计算：单独成模块，避免主包为了一个信号把保存链路整条拖进来。 */
export interface CloseRequest {
  mode: ModeId;
  tabIds: string[];
  /** 批量关闭（关闭其他 / 关闭右侧 / 关闭这一栏）：文案按多篇处理。 */
  batch: boolean;
}

export const [closeRequest, setCloseRequest] = createSignal<CloseRequest | null>(null);

export interface CloseTarget {
  id: string;
  dirty: boolean;
}

/** 把要关的标签分成「可直接关」和「需要确认」两组（纯函数，便于单测）。 */
export function splitCloseTargets(
  tabs: CloseTarget[],
  requestedIds: string[],
): { closeNow: string[]; confirm: string[] } {
  const byId = new Map(tabs.map((tab) => [tab.id, tab]));
  const seen = new Set<string>();
  const closeNow: string[] = [];
  const confirm: string[] = [];
  for (const id of requestedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const tab = byId.get(id);
    if (!tab) continue;
    if (tab.dirty) confirm.push(id);
    else closeNow.push(id);
  }
  return { closeNow, confirm };
}
