import { createSignal } from "solid-js";
import { MAX_LEAVES } from "../../layout/layoutTree";
import { zoneAt } from "../../layout/dropZones";
import { currentMode, groupTabs, leafIds, sessions } from "../../app/modes/store";
import { moveTab } from "../../app/modes/tabs";
import { splitWith } from "../../app/modes/split";
import type { ModeId } from "../../app/modes/types";
import { readIntoPane } from "../../app/document";
import {
  clearDropTarget,
  dropTarget,
  leafAt,
  resolveDrop,
  setDropTarget,
  stripAt,
} from "./dropTarget";
import { dissolveTab, liftTab, moveLifted, settleTab } from "./tabLift";
import { restingLeft } from "./stripMotion";

/** 标签拖拽走指针事件，不用 HTML5 drag-and-drop：
 *  Windows 上 Tauri 的窗口把拖放交给系统处理，页面内的 dragstart/drop 会被判成
 *  "不可投放"，光标显示禁止图标。自己跟踪指针就没有这层干扰。 */
export const [draggingTab, setDraggingTab] = createSignal<string | null>(null);
/** 被拖标签的宽度与名字：手上那块要同形同尺寸 */
export const [dragWidth, setDragWidth] = createSignal(0);
export const [dragLabel, setDragLabel] = createSignal("");

/** 正在从侧栏拖一篇还没打开的文章。与 draggingTab 分开：
 *  它不参与条内排序（没有 insert 落点），只认"移入哪一栏 / 在哪一侧分屏"。 */
export const [draggingArticle, setDraggingArticle] = createSignal<string | null>(null);

/** 指针移动超过这个距离才算拖拽，避免点标签变成拖标签。 */
const THRESHOLD = 4;

/** 拖完紧接着的那次 click 要吞掉，否则松手会顺手切标签。 */
let suppressUntil = 0;

export function clickSuppressed(): boolean {
  return Date.now() < suppressUntil;
}

/** 按标签的实际盒模型算插入位置：被拖的那一篇已经不在条上了，
 *  所以算出来的下标正好是 moveTab 要的"叶内第几个"。 */
function stripIndex(strip: HTMLElement, x: number, dragId: string | null): number {
  const tabs = [...strip.querySelectorAll<HTMLElement>("[data-tab-index]")].filter(
    (el) => el.dataset.tabId !== dragId,
  );
  let index = 0;
  for (const el of tabs) {
    // 用布局位置而不是动画中的盒子：FLIP 正在滑动的标签会让中点来回越过指针，
    // 落点就会在相邻两格之间反复横跳，表现就是拖拽时抖个不停。
    const box = el.getBoundingClientRect();
    if (x > restingLeft(el) + box.width / 2) index = Number(el.dataset.tabIndex) + 1;
    else break;
  }
  return index;
}

/** 每次移动重算落点。条上 → 插入；正文 → 五分区之一。 */
function updateDrop(mode: ModeId, tabId: string, x: number, y: number): void {
  const tab = sessions[mode].tabs.find((item) => item.id === tabId);
  if (!tab) return;

  const strip = stripAt(x, y, ".tabstrip");
  const stripLeaf = strip?.dataset.leafId;
  if (strip && stripLeaf) {
    setDropTarget({ kind: "insert", leafId: stripLeaf, index: stripIndex(strip, x, tabId) });
    return;
  }

  const hit = leafAt(x, y, ".paper");
  const zone = hit ? zoneAt(x, y, hit.box) : null;
  if (!hit || !zone) {
    clearDropTarget();
    return;
  }

  setDropTarget(
    resolveDrop(hit.leafId, zone, {
      sourceLeaf: tab.group,
      leaves: leafIds(mode).length,
      maxLeaves: MAX_LEAVES,
      tabsIn: (leafId) => groupTabs(mode, leafId).length,
    }),
  );
}

/** 松手结算：读的就是屏幕上高亮的那一个落点。返回是否真的动了布局。 */
function applyDrop(mode: ModeId, tabId: string): boolean {
  const target = dropTarget();
  clearDropTarget();
  if (!target) return false;
  if (target.kind === "split") {
    splitWith(mode, tabId, target.leafId, target.side);
    return true;
  }
  if (target.kind === "into") {
    moveTab(mode, tabId, target.leafId, groupTabs(mode, target.leafId).length);
    return true;
  }
  if (target.kind === "insert") {
    moveTab(mode, tabId, target.leafId, target.index);
    return true;
  }
  // blocked：高亮已经置灰并写了原因，这里什么都不做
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
  if (target?.closest(".tab__close")) return;

  const mode = currentMode();
  // Solid 对 pointerdown 做了事件委托，currentTarget 是委托根，得从 target 往上找
  const source = target?.closest<HTMLElement>(".tab");
  if (!mode || !source) return;
  try {
    source.setPointerCapture(event.pointerId);
  } catch {
    // 少数环境下不支持，退回普通的 window 监听
  }
  followPointer({ mode, tabId, label, source, event });
}

/** 指针跟踪的骨架：阈值、捕获释放、Esc 取消、监听摘除。
 *  两种拖拽（标签 / 侧栏文章）只在"抬起什么、怎么算落点、松手做什么"上不同。 */
function trackPointer(ctx: {
  source: HTMLElement;
  event: PointerEvent;
  onBegin: (rect: DOMRect) => void;
  onMove: (event: PointerEvent, grabX: number, grabY: number) => void;
  onFinish: (commit: boolean) => void;
}): void {
  // 尺寸必须在摘下来之前量：一旦把来源从布局里拿走，再量就是 0
  const rect = ctx.source.getBoundingClientRect();
  const grabX = ctx.event.clientX - rect.left;
  const grabY = ctx.event.clientY - rect.top;
  const origin = { x: ctx.event.clientX, y: ctx.event.clientY };
  let active = false;

  const up = () => finish(true);
  const cancel = () => finish(false);

  const move = (event: PointerEvent) => {
    if (!active) {
      if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < THRESHOLD) return;
      active = true;
      ctx.onBegin(rect);
    }
    ctx.onMove(event, grabX, grabY);
  };

  function finish(commit: boolean): void {
    detach();
    if (!active) return;
    suppressUntil = Date.now() + 250;
    ctx.onFinish(commit);
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") finish(false);
  };
  function detach(): void {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", onKey, true);
    releaseCapture(ctx.source, ctx.event.pointerId);
  }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", onKey, true);
}

/** 真正的跟踪循环：抬起、跟手、算落点、松手结算。 */
function followPointer(ctx: {
  mode: ModeId;
  tabId: string;
  label: string;
  source: HTMLElement;
  event: PointerEvent;
}): void {
  const { mode, tabId, label, source } = ctx;

  trackPointer({
    source,
    event: ctx.event,
    onBegin: (rect) => {
      liftTab(source, rect);
      setDragWidth(rect.width);
      setDragLabel(label);
      setDraggingTab(tabId);
      document.body.classList.add("is-tab-dragging");
    },
    onMove: (event, grabX, grabY) => {
      moveLifted(event.clientX - grabX, event.clientY - grabY);
      updateDrop(mode, tabId, event.clientX, event.clientY);
    },
    onFinish: (commit) => {
      const moved = commit ? applyDrop(mode, tabId) : false;
      setDraggingTab(null);
      setDragWidth(0);
      setDragLabel("");
      document.body.classList.remove("is-tab-dragging");
      if (!moved) return dissolveTab();
      settleTab(tabId);
    },
  });
}

/** 侧栏文章拖进编辑区：只认五分区，条上不接。 */
function updateArticleDrop(mode: ModeId, x: number, y: number): void {
  const hit = leafAt(x, y, ".paper");
  const zone = hit ? zoneAt(x, y, hit.box) : null;
  if (!hit || !zone) {
    clearDropTarget();
    return;
  }
  setDropTarget(
    resolveDrop(hit.leafId, zone, {
      sourceLeaf: null,
      leaves: leafIds(mode).length,
      maxLeaves: MAX_LEAVES,
      tabsIn: (leafId) => groupTabs(mode, leafId).length,
    }),
  );
}

/** 从侧栏拖一篇还没打开的文章：落在中心就开在这一栏，落在边缘就在那一侧分屏。 */
export function startArticleDrag(event: PointerEvent, path: string, label: string): void {
  if (event.button !== 0) return;
  const target = event.target as Element | null;
  const source = target?.closest<HTMLElement>(".art-item");
  const mode = currentMode();
  if (!source || !mode) return;
  try {
    source.setPointerCapture(event.pointerId);
  } catch {
    // 少数环境下不支持，退回普通的 window 监听
  }

  trackPointer({
    source,
    event,
    onBegin: (rect) => {
      liftTab(source, rect);
      setDragWidth(rect.width);
      setDragLabel(label);
      setDraggingArticle(path);
      document.body.classList.add("is-tab-dragging");
    },
    onMove: (event, grabX, grabY) => {
      moveLifted(event.clientX - grabX, event.clientY - grabY);
      updateArticleDrop(mode, event.clientX, event.clientY);
    },
    onFinish: (commit) => {
      const target = commit ? dropTarget() : null;
      clearDropTarget();
      setDraggingArticle(null);
      setDragWidth(0);
      setDragLabel("");
      document.body.classList.remove("is-tab-dragging");
      if (!target || target.kind === "insert" || target.kind === "blocked") {
        dissolveTab();
        return;
      }
      const side = target.kind === "split" ? target.side : null;
      void readIntoPane(path, target.leafId, side);
      dissolveTab();
    },
  });
}
