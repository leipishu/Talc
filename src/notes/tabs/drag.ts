import { createSignal } from "solid-js";
import { dissolveTab, liftTab, moveLifted, settleTab } from "../../ui/shell/tabLift";
import { MAX_LEAVES, collectLeaves, findLeaf } from "../../layout/layoutTree";
import type { SplitSide } from "../../layout/layoutTree";
import { loadInto } from "../io";
import { activeTab, leafOfTab, moveTab, splitWith } from "../store/tabs";
import { workspace } from "../store/workspace";

/** 笔记标签条的拖拽：组内换位、跨叶子搬运、拖到叶子边缘开分屏。
 *
 *  与博客共用"手上那一块"的动作（`ui/shell/tabLift`），但落点语义不同：
 *  博客是固定的主栏 / 副栏两组，笔记是一棵布局树，目标可以是任意叶子，
 *  分屏也发生在被指向的那一栏上，而不是整个编辑区。
 *
 *  走指针事件而不是 HTML5 拖放：Windows 上 Tauri 把窗口级拖放交给系统，
 *  页面内的 dragstart / drop 会被判成"不可投放"。 */

export const [draggingTab, setDraggingTab] = createSignal<string | null>(null);
/** 落到某条标签条上：插在第几个（去掉被拖那一篇之后的序号） */
export const [dropAt, setDropAt] = createSignal<{ leafId: string; index: number } | null>(null);
/** 落到某个叶子的边缘：往这一侧开分屏 */
export const [dropSplit, setDropSplit] = createSignal<{ leafId: string; side: SplitSide } | null>(
  null,
);
/** 落点轮廓要与被拖的标签同形同尺寸 */
export const [dragWidth, setDragWidth] = createSignal(0);
export const [dragLabel, setDragLabel] = createSignal("");

/** 指针移动超过这个距离才算拖拽，避免点标签变成拖标签。 */
const THRESHOLD = 4;
/** 标签条下沿再往下这么多像素仍按"在条上"处理，手抖不会变成开分屏。 */
const STRIP_GRAB = 20;

let suppressUntil = 0;

/** 拖完紧接着的那次 click 要吞掉，否则松手会顺手切标签。 */
export function clickSuppressed(): boolean {
  return Date.now() < suppressUntil;
}

/** 边缘带：靠边就是"往这一侧开分屏"。 */
function sideAt(x: number, y: number, box: DOMRect): SplitSide | null {
  const px = (x - box.left) / Math.max(1, box.width);
  const py = (y - box.top) / Math.max(1, box.height);
  if (px < 0.24) return "left";
  if (px > 0.76) return "right";
  if (py < 0.18) return "top";
  if (py > 0.82) return "bottom";
  return null;
}

/** 按标签的实际盒模型算插入位置。被拖的那一篇已经不在条上了，
 *  所以算出来的下标正好是 `moveTab` 要的"组内第几个"。 */
function stripIndex(strip: HTMLElement, x: number, dragId: string | null): number {
  const tabs = [...strip.querySelectorAll<HTMLElement>("[data-ntab-index]")].filter(
    (el) => el.dataset.tabId !== dragId,
  );
  let index = 0;
  for (const el of tabs) {
    const box = el.getBoundingClientRect();
    if (x > box.left + box.width / 2) index = Number(el.dataset.ntabIndex) + 1;
    else break;
  }
  return index;
}

/** 指针是否在某条标签条上（含下沿容差带）。这一段不能靠 elementFromPoint：
 *  容差带里命中的是编辑器，不是条。 */
function stripNear(x: number, y: number): HTMLElement | null {
  for (const strip of document.querySelectorAll<HTMLElement>(".ntabs__list")) {
    const box = strip.getBoundingClientRect();
    if (x < box.left || x > box.right) continue;
    if (y < box.top || y > box.bottom + STRIP_GRAB) continue;
    return strip;
  }
  return null;
}

type Target =
  | { kind: "strip"; leafId: string; index: number }
  | { kind: "leaf"; leafId: string; side: SplitSide | null }
  | { kind: "none" };

function targetUnder(x: number, y: number): Target {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;

  const strip = el?.closest<HTMLElement>(".ntabs__list") ?? stripNear(x, y);
  const leafId = strip?.dataset.leaf;
  if (strip && leafId) {
    return { kind: "strip", leafId, index: stripIndex(strip, x, draggingTab()) };
  }

  const leaf = el?.closest<HTMLElement>(".nleaf");
  const onLeaf = leaf?.dataset.leaf;
  if (leaf && onLeaf) {
    return { kind: "leaf", leafId: onLeaf, side: sideAt(x, y, leaf.getBoundingClientRect()) };
  }
  return { kind: "none" };
}

function clearState(): void {
  setDraggingTab(null);
  setDragWidth(0);
  setDragLabel("");
  setDropAt(null);
  setDropSplit(null);
  document.body.classList.remove("is-tab-dragging");
}

/** 每次移动重算落点。三种语义各自独立：条内换位、跨栏搬运、边缘开分屏。 */
function updateDrop(tabId: string, x: number, y: number): void {
  const hit = targetUnder(x, y);
  const from = leafOfTab(tabId);
  if (!from) return;

  if (hit.kind === "strip") {
    setDropAt({ leafId: hit.leafId, index: hit.index });
    setDropSplit(null);
    return;
  }

  if (hit.kind === "leaf") {
    const side = hit.side;
    // 同一栏只有这一篇时开分屏会把主栏搬空，等于原地不动
    const canSplit =
      side !== null &&
      collectLeaves(workspace.layout).length < MAX_LEAVES &&
      (hit.leafId !== from.id || from.tabs.length > 1);
    if (side && canSplit) {
      setDropSplit({ leafId: hit.leafId, side });
      setDropAt(null);
      return;
    }
    // 落在另一栏的正文上：整栏接收，插到那一栏的条尾
    if (hit.leafId !== from.id) {
      const target = findLeaf(workspace.layout, hit.leafId);
      setDropAt({ leafId: hit.leafId, index: target?.tabs.length ?? 0 });
      setDropSplit(null);
      return;
    }
  }

  setDropAt(null);
  setDropSplit(null);
}

/** 松手结算：分屏优先，其次换位 / 搬运。返回是否真的动了布局。 */
function applyDrop(tabId: string): boolean {
  const split = dropSplit();
  if (split) return splitWith(tabId, split.leafId, split.side);

  const at = dropAt();
  if (at) return moveTab(tabId, at.leafId, at.index);
  return false;
}

/** 捕获可能在元素被摘掉之后失效，释放失败不算错误。 */
function releaseCapture(source: HTMLElement, pointerId: number): void {
  try {
    source.releasePointerCapture(pointerId);
  } catch {
    // 已经释放过就算了
  }
}

/** 在标签上按下左键开始跟踪；移动超过阈值才算拖拽，避免误触。 */
export function startTabDrag(event: PointerEvent, tabId: string, label: string): void {
  if (event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest(".ntab__close")) return;

  // Solid 对 pointerdown 做了事件委托，currentTarget 是委托根，得从 target 往上找
  const source = target?.closest<HTMLElement>(".ntab");
  if (!source) return;
  try {
    source.setPointerCapture(event.pointerId);
  } catch {
    // 少数环境下不支持，退回普通的 window 监听
  }
  followPointer({ tabId, label, source, event });
}

/** 真正的跟踪循环：抬起、跟手、算落点、松手结算。 */
function followPointer(ctx: {
  tabId: string;
  label: string;
  source: HTMLElement;
  event: PointerEvent;
}): void {
  const { tabId, label, source, event } = ctx;
  // 尺寸必须在摘下来之前量：setDraggingTab 一写，这一篇立刻从条上消失，之后量到的是 0
  const rect = source.getBoundingClientRect();
  const grabX = event.clientX - rect.left;
  const grabY = event.clientY - rect.top;
  const origin = { x: event.clientX, y: event.clientY };
  let active = false;

  const begin = () => {
    active = true;
    liftTab(source, rect);
    setDragWidth(rect.width);
    setDragLabel(label);
    setDraggingTab(tabId);
    document.body.classList.add("is-tab-dragging");
  };

  const up = () => finish(true);
  const cancel = () => finish(false);

  const move = (e: PointerEvent) => {
    if (!active) {
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < THRESHOLD) return;
      begin();
    }
    moveLifted(e.clientX - grabX, e.clientY - grabY);
    updateDrop(tabId, e.clientX, e.clientY);
  };

  const finish = (commit: boolean) => {
    detach();
    if (!active) return;
    suppressUntil = Date.now() + 250;
    const moved = commit ? applyDrop(tabId) : false;
    clearState();
    if (!moved) return dissolveTab();
    settleTab(tabId, leafScope(tabId));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") finish(false);
  };
  function detach(): void {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", onKey, true);
    releaseCapture(source, event.pointerId);
  }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", onKey, true);
}

/** 同一篇笔记可能同时开在两个窗格：落位动画只能去它现在所在的那一栏里找。 */
function leafScope(tabId: string): ParentNode {
  const leaf = leafOfTab(tabId);
  if (!leaf) return document;
  return document.querySelector(`.nleaf[data-leaf="${CSS.escape(leaf.id)}"]`) ?? document;
}

/** 从文件树拖进窗格。树内移动走 HTML5 拖放（见 `explorer/Row.tsx`），
 *  这里只补"落到编辑区"那一半——落点语义与拖标签完全相同：
 *  条上插入、跨栏搬运、边缘开分屏。 */
export function updateRowDrop(x: number, y: number): void {
  const hit = targetUnder(x, y);

  if (hit.kind === "strip") {
    setDropAt({ leafId: hit.leafId, index: hit.index });
    setDropSplit(null);
    return;
  }

  if (hit.kind === "leaf") {
    if (hit.side && collectLeaves(workspace.layout).length < MAX_LEAVES) {
      setDropSplit({ leafId: hit.leafId, side: hit.side });
      setDropAt(null);
      return;
    }
    const target = findLeaf(workspace.layout, hit.leafId);
    setDropAt({ leafId: hit.leafId, index: target?.tabs.length ?? 0 });
    setDropSplit(null);
    return;
  }

  setDropAt(null);
  setDropSplit(null);
}

export function clearRowDrop(): void {
  setDropAt(null);
  setDropSplit(null);
  setDragLabel("");
}

/** 松手结算：分屏优先，其次插进目标栏的条尾。
 *  多选时只开第一篇——一次拖十篇进来会把标签条瞬间塞满。 */
export async function dropRowsInto(paths: string[]): Promise<void> {
  const split = dropSplit();
  const at = dropAt();
  clearRowDrop();
  const path = paths[0];
  if (!path) return;

  if (split) {
    // 先开在当前栏，再把它分出去：openNote 只认"已经存在的标签"
    await loadInto(path);
    const tab = activeTab();
    if (tab) splitWith(tab.id, split.leafId, split.side);
    return;
  }

  if (!at) return;
  await loadInto(path, { leafId: at.leafId });
  const tab = activeTab();
  if (tab) moveTab(tab.id, at.leafId, at.index);
}
