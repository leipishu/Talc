import { createSignal } from "solid-js";
import {
  currentMode,
  groupTabs,
  moveTab,
  sessions,
  setSplitSide,
  splitOpen,
  splitWith,
} from "../../app/modes/store";
import type { ModeId, Pane, SplitSide } from "../../app/modes/types";

/** 标签拖拽走指针事件，不用 HTML5 drag-and-drop：
 *  Windows 上 Tauri 的窗口把拖放交给系统处理，页面内的 dragstart/drop 会被判成
 *  "不可投放"，光标显示禁止图标。自己跟踪指针就没有这层干扰。 */
export const [draggingTab, setDraggingTab] = createSignal<string | null>(null);
/** 拖到编辑区边缘时的落点（会开出分屏的那一侧） */
export const [dropSide, setDropSide] = createSignal<SplitSide | null>(null);
/** 拖到另一个窗格里：高亮那一栏 */
export const [dropPane, setDropPane] = createSignal<Pane | null>(null);
/** 插入位置：哪一组、组内第几个（0..组内标签数） */
export const [dropIndex, setDropIndex] = createSignal<{ group: Pane; index: number } | null>(null);
/** 被拖标签的宽度与名字：占位块要和它同形同尺寸 */
export const [dragWidth, setDragWidth] = createSignal(0);
export const [dragLabel, setDragLabel] = createSignal("");
/** 跟着光标的小标签，位置用视口坐标 */
export const [ghost, setGhost] = createSignal<{ x: number; y: number; label: string } | null>(null);

/** 拖完紧接着的那次 click 要吞掉，否则松手会顺手切标签。 */
let suppressUntil = 0;

export function clickSuppressed(): boolean {
  return Date.now() < suppressUntil;
}

function sideAt(x: number, y: number, box: DOMRect): SplitSide | null {
  const px = (x - box.left) / Math.max(1, box.width);
  const py = (y - box.top) / Math.max(1, box.height);
  if (px < 0.24) return "left";
  if (px > 0.76) return "right";
  if (py > 0.82) return "bottom";
  return null;
}

type Target =
  | { kind: "strip"; group: Pane; index: number }
  | { kind: "editor"; pane: Pane; side: SplitSide | null }
  | { kind: "none" };

/** 按标签的实际盒模型算插入位置：被拖的那一篇已经不在条上了，
 *  所以算出来的下标正好是 moveTab 要的"组内第几个"。 */
function stripIndex(strip: HTMLElement, x: number, dragId: string | null): number {
  const tabs = [...strip.querySelectorAll<HTMLElement>("[data-tab-index]")].filter(
    (el) => el.dataset.tabId !== dragId,
  );
  let index = 0;
  for (const el of tabs) {
    const box = el.getBoundingClientRect();
    if (x > box.left + box.width / 2) index = Number(el.dataset.tabIndex) + 1;
    else break;
  }
  return index;
}

function groupOf(el: Element | null): Pane {
  const strip = el?.closest<HTMLElement>("[data-tab-group]");
  return strip?.dataset.tabGroup === "split" ? "split" : "main";
}

function paneOf(el: Element | null): Pane {
  const pane = el?.closest<HTMLElement>("[data-pane]");
  return pane?.dataset.pane === "split" ? "split" : "main";
}

function targetUnder(x: number, y: number): Target {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;

  const strip = el?.closest<HTMLElement>(".tabstrip");
  if (strip) {
    return { kind: "strip", group: groupOf(strip), index: stripIndex(strip, x, draggingTab()) };
  }

  const editor = el?.closest<HTMLElement>("[data-drop='editor']");
  if (editor) {
    const id = currentMode();
    // 还没分屏时，落在边缘就是"往那一侧开分屏"
    const side = id && !splitOpen(id) ? sideAt(x, y, editor.getBoundingClientRect()) : null;
    return { kind: "editor", pane: paneOf(el), side };
  }
  return { kind: "none" };
}

function clear(): void {
  setDraggingTab(null);
  setDragWidth(0);
  setDragLabel("");
  setDropSide(null);
  setDropPane(null);
  setDropIndex(null);
  setGhost(null);
  document.body.classList.remove("is-tab-dragging");
}

/** 松手时按落点决定动作：开分屏 / 搬到另一栏 / 换位置。 */
function applyDrop(
  mode: ModeId,
  tabId: string,
  hit: Target,
  side: SplitSide | null,
  index: number | null,
): void {
  const group = sessions[mode].tabs.find((tab) => tab.id === tabId)?.group;

  if (hit.kind === "editor") {
    // 还没分屏：落在边缘就开分屏
    if (side && !splitOpen(mode)) {
      splitWith(mode, tabId, side);
      return;
    }
    // 已经是副栏里的标签：落在别的边缘就换方向
    if (side && group === "split") {
      setSplitSide(mode, side);
      return;
    }
    // 落在另一栏的正文上：搬过去
    if (group && hit.pane !== group)
      moveTab(mode, tabId, hit.pane, groupTabs(mode, hit.pane).length);
    return;
  }

  if (index === null) return;
  if (hit.kind === "strip") moveTab(mode, tabId, hit.group, index);
}

/** 在标签上按下左键开始跟踪；移动超过 4px 才算拖拽，避免误触。 */
export function startTabDrag(event: PointerEvent, tabId: string, label: string): void {
  if (event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest(".tab__close")) return;

  const mode = currentMode();
  if (!mode) return;

  // Solid 对 pointerdown 做了事件委托，currentTarget 是委托根，得从 target 往上找
  const source = (event.target as Element | null)?.closest<HTMLElement>(".tab") ?? null;
  try {
    source?.setPointerCapture(event.pointerId);
  } catch {
    // 少数环境下不支持，退回普通的 window 监听
  }

  const origin = { x: event.clientX, y: event.clientY };
  let active = false;

  const track = (e: PointerEvent) => {
    if (!active) {
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 4) return;
      active = true;
      setDraggingTab(tabId);
      setDragWidth(source?.getBoundingClientRect().width ?? 120);
      setDragLabel(label);
      document.body.classList.add("is-tab-dragging");
    }
    setGhost({ x: e.clientX, y: e.clientY, label });

    const hit = targetUnder(e.clientX, e.clientY);
    const group = sessions[mode].tabs.find((tab) => tab.id === tabId)?.group;

    // 没分屏时边缘=开分屏；已经在副栏里时边缘=换方向
    const allowSide = !splitOpen(mode) || group === "split";
    setDropSide(hit.kind === "editor" && allowSide ? hit.side : null);
    setDropIndex(hit.kind === "strip" ? { group: hit.group, index: hit.index } : null);
    // 落在另一个窗格的正文上：提示"松手就搬过去"
    setDropPane(hit.kind === "editor" && group && hit.pane !== group ? hit.pane : null);
  };

  const stop = (e: PointerEvent) => {
    window.removeEventListener("pointermove", track);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    try {
      source?.releasePointerCapture(event.pointerId);
    } catch {
      // 已经释放过就算了
    }
    if (!active) return;

    suppressUntil = Date.now() + 250;
    const side = dropSide();
    const at = dropIndex();
    const hit = targetUnder(e.clientX, e.clientY);
    clear();
    applyDrop(mode, tabId, hit, side, at?.index ?? null);
  };

  window.addEventListener("pointermove", track);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}
