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
import { readIntoPane } from "../../app/document";
import { dissolveTab, liftTab, moveLifted, settleTab } from "./tabLift";

/** 标签拖拽走指针事件，不用 HTML5 drag-and-drop：
 *  Windows 上 Tauri 的窗口把拖放交给系统处理，页面内的 dragstart/drop 会被判成
 *  "不可投放"，光标显示禁止图标。自己跟踪指针就没有这层干扰。 */
export const [draggingTab, setDraggingTab] = createSignal<string | null>(null);
/** 拖到编辑区边缘时的落点（会开出分屏的那一侧） */
export const [dropSide, setDropSide] = createSignal<SplitSide | null>(null);
/** 拖到另一个窗格里：高亮那一栏，并在它的标签条末尾预演插入 */
export const [dropPane, setDropPane] = createSignal<Pane | null>(null);
/** 插入位置：哪一组、组内第几个（0..组内标签数） */
export const [dropIndex, setDropIndex] = createSignal<{ group: Pane; index: number } | null>(null);
/** 被拖标签的宽度与名字：落点轮廓要和它同形同尺寸 */
export const [dragWidth, setDragWidth] = createSignal(0);
export const [dragLabel, setDragLabel] = createSignal("");

/** 正在从侧栏拖一篇还没打开的文章。与 draggingTab 分开：
 *  它不参与条内排序（没有 dropIndex），只是把"有东西在手上"这件事告诉舞台。 */
export const [draggingArticle, setDraggingArticle] = createSignal<string | null>(null);

/** 指针移动超过这个距离才算拖拽，避免点标签变成拖标签。 */
const THRESHOLD = 4;

/** 拖完紧接着的那次 click 要吞掉，否则松手会顺手切标签。 */
let suppressUntil = 0;

export function clickSuppressed(): boolean {
  return Date.now() < suppressUntil;
}

/** 编辑区四条边上的投放带：靠边就是"往这一侧开分屏"。
 *  判定只看几何，不看预览画了什么——预览只是盖在布局上的一层示意，
 *  所以指针离开边缘带就立刻取消，拖回去不会被"已经分屏"的假象带偏。 */
function sideAt(x: number, y: number, box: DOMRect): SplitSide | null {
  const px = (x - box.left) / Math.max(1, box.width);
  const py = (y - box.top) / Math.max(1, box.height);
  if (px < 0.24) return "left";
  if (px > 0.76) return "right";
  if (py < 0.18) return "top";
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

/** 标签条下沿再往下放这么多像素，仍然算"在条上"。
 *  指针压着条底边走的时候手一抖就掉到下面的编辑器里：轻则占位块消失、
 *  看着像拖不稳；重则落进左右投放带，本来只想换个顺序却变成了开分屏。
 *  所以判定区比视觉边界低一截，条下面这一条窄带仍按"换顺序"处理。 */
const STRIP_GRAB = 20;

/** 指针是否在某条标签条上（含下沿那条容差带）。
 *  这一段不能靠 elementFromPoint：容差带里命中的是编辑器，不是条。 */
function stripNear(x: number, y: number): HTMLElement | null {
  for (const strip of document.querySelectorAll<HTMLElement>(".tabstrip")) {
    const box = strip.getBoundingClientRect();
    if (x < box.left || x > box.right) continue;
    if (y < box.top || y > box.bottom + STRIP_GRAB) continue;
    return strip;
  }
  return null;
}

function targetUnder(x: number, y: number): Target {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;

  const strip = el?.closest<HTMLElement>(".tabstrip") ?? stripNear(x, y);
  if (strip) {
    return { kind: "strip", group: groupOf(strip), index: stripIndex(strip, x, draggingTab()) };
  }

  const editor = el?.closest<HTMLElement>("[data-drop='editor']");
  if (editor) {
    return { kind: "editor", pane: paneOf(el), side: sideAt(x, y, editor.getBoundingClientRect()) };
  }
  return { kind: "none" };
}

function clearState(): void {
  setDraggingTab(null);
  setDragWidth(0);
  setDragLabel("");
  setDropSide(null);
  setDropPane(null);
  setDropIndex(null);
  document.body.classList.remove("is-tab-dragging");
}

/** 每次移动重算落点：条内换位、跨栏搬运、边缘开分屏，三种语义各自独立。 */
function updateDrop(mode: ModeId, tabId: string, x: number, y: number): void {
  const hit = targetUnder(x, y);
  const tab = sessions[mode].tabs.find((item) => item.id === tabId);
  if (!tab) return;
  const group = tab.group;

  if (hit.kind === "strip") {
    setDropIndex({ group: hit.group, index: hit.index });
    setDropSide(null);
    setDropPane(null);
    return;
  }

  if (hit.kind === "editor") {
    // 只有"这一组还有别的标签"时开分屏才有意义，否则主栏搬空后立刻又被收回来
    const canSplit = !splitOpen(mode) && groupTabs(mode, group).length > 1;
    if (hit.side && (group === "split" || canSplit)) {
      setDropSide(hit.side);
      setDropIndex(null);
      setDropPane(null);
      return;
    }
    // 落在另一栏的正文上：整栏高亮，并在那一栏的条尾预演插入
    if (hit.pane !== group) {
      setDropPane(hit.pane);
      setDropIndex({ group: hit.pane, index: groupTabs(mode, hit.pane).length });
      setDropSide(null);
      return;
    }
  }

  setDropIndex(null);
  setDropSide(null);
  setDropPane(null);
}

/** 松手时按落点决定动作：开分屏 / 换分屏方向 / 搬到另一栏 / 换位置。 */
function applyDrop(
  mode: ModeId,
  tabId: string,
  hit: Target,
  side: SplitSide | null,
  index: number | null,
): void {
  const group = sessions[mode].tabs.find((tab) => tab.id === tabId)?.group;

  if (hit.kind === "editor") {
    if (side && !splitOpen(mode) && groupTabs(mode, group ?? "main").length > 1) {
      splitWith(mode, tabId, side);
      return;
    }
    if (side && group === "split") {
      setSplitSide(mode, side);
      return;
    }
    if (group && hit.pane !== group) {
      moveTab(mode, tabId, hit.pane, groupTabs(mode, hit.pane).length);
    }
    return;
  }

  if (index === null) return;
  if (hit.kind === "strip") moveTab(mode, tabId, hit.group, index);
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
  onFinish: (commit: boolean, event?: PointerEvent) => void;
}): void {
  // 尺寸必须在摘下来之前量：一旦把来源从布局里拿走，再量就是 0
  const rect = ctx.source.getBoundingClientRect();
  const grabX = ctx.event.clientX - rect.left;
  const grabY = ctx.event.clientY - rect.top;
  const origin = { x: ctx.event.clientX, y: ctx.event.clientY };
  let active = false;

  const up = (event: PointerEvent) => finish(true, event);
  const cancel = () => finish(false);

  const move = (event: PointerEvent) => {
    if (!active) {
      if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < THRESHOLD) return;
      active = true;
      ctx.onBegin(rect);
    }
    ctx.onMove(event, grabX, grabY);
  };

  function finish(commit: boolean, event?: PointerEvent): void {
    detach();
    if (!active) return;
    suppressUntil = Date.now() + 250;
    ctx.onFinish(commit, event);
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
    onFinish: (commit, event) => {
      const side = dropSide();
      const at = dropIndex();
      const hit = commit && event ? targetUnder(event.clientX, event.clientY) : null;
      clearState();
      if (!hit) return dissolveTab();
      applyDrop(mode, tabId, hit, side, at?.index ?? null);
      settleTab(tabId);
    },
  });
}

/** 指针落在编辑区的哪里：靠边就开分屏，中间就放进这一栏。 */
function articleTarget(x: number, y: number): { side: SplitSide | null; pane: Pane } | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const editor = el?.closest<HTMLElement>("[data-drop='editor']");
  if (!editor) return null;
  return { side: sideAt(x, y, editor.getBoundingClientRect()), pane: paneOf(el) };
}

function clearArticle(): void {
  setDraggingArticle(null);
  setDragWidth(0);
  setDragLabel("");
  setDropSide(null);
  setDropPane(null);
  document.body.classList.remove("is-tab-dragging");
}

/** 从侧栏拖一篇还没打开的文章：落在编辑区边缘就开分屏，落在中间就正常打开。
 *  它不参与标签排序，所以全程不写 dropIndex——标签条上不会冒出插入标记。 */
export function startArticleDrag(event: PointerEvent, path: string, label: string): void {
  if (event.button !== 0) return;
  const target = event.target as Element | null;
  const source = target?.closest<HTMLElement>(".art-item");
  if (!source) return;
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
      const hit = articleTarget(event.clientX, event.clientY);
      setDropSide(hit?.side ?? null);
      setDropPane(hit && !hit.side ? hit.pane : null);
    },
    onFinish: (commit, event) => {
      const hit = commit && event ? articleTarget(event.clientX, event.clientY) : null;
      clearArticle();
      if (!hit) return dissolveTab();
      void readIntoPane(path, hit.pane, hit.side);
      dissolveTab();
    },
  });
}
