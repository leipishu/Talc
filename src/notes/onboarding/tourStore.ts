import { createSignal } from "solid-js";
import { graphOpen, setGraphOpen } from "../graph/store";
import { setWorkspace, workspace } from "../store/workspace";

const KEY = "talc.tour.v1";

function read(): boolean {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as { done?: unknown };
    return raw.done === true;
  } catch {
    return false;
  }
}

/** 是否已经看过功能导览。与“建库向导”分开存：那个记的是库，这个记的是界面。 */
export const [tourDone, setTourDone] = createSignal(read());

/** 当前停在第几步；`null` 表示没有在导览。 */
export const [tourStep, setTourStep] = createSignal<number | null>(null);

/** 导览开始前的面板状态。结束时原样放回去——导览为了讲解会拉开侧栏，
 *  走完却把用户的布局留在“搜索/标签”上，比不做导览还烦。 */
interface Layout {
  leftOpen: boolean;
  leftView: string;
  rightOpen: boolean;
  rightView: string;
  graph: boolean;
}

let layout: Layout | null = null;

export function rememberLayout(): void {
  if (layout) return;
  layout = {
    leftOpen: workspace.left.open,
    leftView: workspace.left.view,
    rightOpen: workspace.right.open,
    rightView: workspace.right.view,
    graph: graphOpen(),
  };
}

export function restoreLayout(): void {
  if (!layout) return;
  setWorkspace("left", "open", layout.leftOpen);
  setWorkspace("left", "view", layout.leftView);
  setWorkspace("right", "open", layout.rightOpen);
  setWorkspace("right", "view", layout.rightView);
  setGraphOpen(layout.graph);
  layout = null;
}

export function startTour(): void {
  setTourStep(0);
}

/** 结束导览。跳过也算看过——同一台机器上不再自动弹第二次。 */
export function endTour(): void {
  setTourStep(null);
  setTourDone(true);
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ done: true, version: 1 }));
  } catch {
    // 隐私模式/配额不足：本次会话内不再打扰
  }
}

export function resetTour(): void {
  setTourStep(null);
  setTourDone(false);
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // 忽略
  }
}

/** 设置里的“重放导览”：在当前库里立刻从头走一遍。 */
export function replayTour(): void {
  resetTour();
  startTour();
}

/** 下一步；走到头就收尾。 */
export function advanceTour(total: number): void {
  const at = tourStep();
  if (at === null) return;
  if (at + 1 >= total) {
    endTour();
    return;
  }
  setTourStep(at + 1);
}

export function rewindTour(): void {
  const at = tourStep();
  if (at === null || at === 0) return;
  setTourStep(at - 1);
}
