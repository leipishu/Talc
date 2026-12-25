import { createSignal } from "solid-js";
import { dissolveTab, liftTab, moveLifted, settleTab } from "../../ui/shell/tabLift";
import { restingLeft } from "../../ui/shell/stripMotion";
import { MAX_LEAVES, collectLeaves, findLeaf } from "../../layout/layoutTree";
import { zoneAt } from "../../layout/dropZones";
import { loadInto } from "../io";
import { activeTab, leafOfTab, moveTab, splitWith } from "../store/tabs";
import { workspace } from "../store/workspace";
import {
  clearDropTarget,
  dropTarget,
  leafAt,
  resolveDrop,
  setDropTarget,
  stripAt,
} from "../../ui/shell/dropTarget";
import type { DropTarget } from "../../ui/shell/dropTarget";

/** 笔记标签条的拖拽：组内换位、跨叶子搬运、拖到叶子边缘开分屏。
 *
 *  落点规则与博客共用 `ui/shell/dropTarget`：五分区、不可用置灰、条上只算插入。
 *  与博客的差别只在"落到哪棵布局树"——这里写笔记的 workspace。 */

export const [draggingTab, setDraggingTab] = createSignal<string | null>(null);
/** 落点轮廓要与被拖的标签同形同尺寸 */
export const [dragWidth, setDragWidth] = createSignal(0);
export const [dragLabel, setDragLabel] = createSignal("");

/** 指针移动超过这个距离才算拖拽，避免点标签变成拖标签。 */
const THRESHOLD = 4;

let suppressUntil = 0;

/** 拖完紧接着的那次 click 要吞掉，否则松手会顺手切标签。 */
export function clickSuppressed(): boolean {
  return Date.now() < suppressUntil;
}

/** 按标签的实际盒模型算插入位置。被拖的那一篇已经不在条上了，
 *  所以算出来的下标正好是 `moveTab` 要的"组内第几个"。 */
function stripIndex(strip: HTMLElement, x: number, dragId: string | null): number {
  const tabs = [...strip.querySelectorAll<HTMLElement>("[data-ntab-index]")].filter(
    (el) => el.dataset.tabId !== dragId,
  );
  let index = 0;
  for (const el of tabs) {
    // 用布局位置而不是动画中的盒子：FLIP 正在滑动的标签会让中点来回越过指针
    const box = el.getBoundingClientRect();
    if (x > restingLeft(el) + box.width / 2) index = Number(el.dataset.ntabIndex) + 1;
    else break;
  }
  return index;
}

/** 每次移动重算落点。条上 → 插入；叶子正文 → 五分区之一。 */
function updateDrop(tabId: string, x: number, y: number): void {
  const from = leafOfTab(tabId);
  if (!from) return;

  const strip = stripAt(x, y, ".ntabs__list");
  const stripLeaf = strip?.dataset.leaf;
  if (strip && stripLeaf) {
    setDropTarget({ kind: "insert", leafId: stripLeaf, index: stripIndex(strip, x, tabId) });
    return;
  }

  const hit = leafAt(x, y, ".nleaf");
  const zone = hit ? zoneAt(x, y, hit.box) : null;
  if (!hit || !zone) {
    clearDropTarget();
    return;
  }

  setDropTarget(
    resolveDrop(hit.leafId, zone, {
      sourceLeaf: from.id,
      leaves: collectLeaves(workspace.layout).length,
      maxLeaves: MAX_LEAVES,
      tabsIn: (leafId) => findLeaf(workspace.layout, leafId)?.tabs.length ?? 0,
    }),
  );
}

/** 松手结算：读的就是屏幕上高亮的那一个落点。返回是否真的动了布局。 */
function applyDrop(tabId: string): boolean {
  const target = dropTarget();
  clearDropTarget();
  if (!target) return false;
  if (target.kind === "split") return splitWith(tabId, target.leafId, target.side);
  if (target.kind === "into") {
    const leaf = findLeaf(workspace.layout, target.leafId);
    return moveTab(tabId, target.leafId, leaf?.tabs.length ?? 0);
  }
  if (target.kind === "insert") return moveTab(tabId, target.leafId, target.index);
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

/** 指针跟踪的骨架：阈值、捕获释放、Esc 取消、监听摘除。
 *  标签拖拽与文件树拖拽只在"抬起什么、怎么算落点、松手做什么"上不同。 */
export function trackPointer(ctx: {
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

/** 标签的跟踪循环：抬起、跟手、算落点、松手结算。 */
function followPointer(ctx: {
  tabId: string;
  label: string;
  source: HTMLElement;
  event: PointerEvent;
}): void {
  const { tabId, label, source, event } = ctx;
  trackPointer({
    source,
    event,
    onBegin: (rect) => {
      liftTab(source, rect);
      setDragWidth(rect.width);
      setDragLabel(label);
      setDraggingTab(tabId);
      document.body.classList.add("is-tab-dragging");
    },
    onMove: (event, grabX, grabY) => {
      moveLifted(event.clientX - grabX, event.clientY - grabY);
      updateDrop(tabId, event.clientX, event.clientY);
    },
    onFinish: (commit) => {
      suppressUntil = Date.now() + 250;
      const moved = commit ? applyDrop(tabId) : false;
      setDraggingTab(null);
      setDragWidth(0);
      setDragLabel("");
      document.body.classList.remove("is-tab-dragging");
      if (!moved) return dissolveTab();
      settleTab(tabId, leafScope(tabId));
    },
  });
}

/** 同一篇笔记可能同时开在两个窗格：落位动画只能去它现在所在的那一栏里找。 */
function leafScope(tabId: string): ParentNode {
  const leaf = leafOfTab(tabId);
  if (!leaf) return document;
  return document.querySelector(`.nleaf[data-leaf="${CSS.escape(leaf.id)}"]`) ?? document;
}

/** 从文件树拖进窗格。树内移动走 HTML5 拖放（见 `explorer/Row.tsx`），
 *  这里只补"落到编辑区"那一半——落点语义与拖标签完全相同。 */
/** 只算落点、不写信号：松手那一刻要按坐标重算，不能信「拖动过程中最后写进去的值」。
 *
 *  HTML5 拖拽在指针进出子元素、切窗口时会补发 dragleave，updateRowDrop 里的
 *  清理会把落点清空；只按信号结算就会出现「框闪一下、松手什么都不发生」。
 *  所以这里做成纯函数，拖动时用来画，松手时用来算。 */
export function resolveRowTarget(x: number, y: number): DropTarget | null {
  const strip = stripAt(x, y, ".ntabs__list");
  const stripLeaf = strip?.dataset.leaf;
  if (strip && stripLeaf) {
    return { kind: "insert", leafId: stripLeaf, index: stripIndex(strip, x, null) };
  }

  const hit = leafAt(x, y, ".nleaf");
  const zone = hit ? zoneAt(x, y, hit.box) : null;
  if (!hit || !zone) return null;
  return resolveDrop(hit.leafId, zone, {
    sourceLeaf: null,
    leaves: collectLeaves(workspace.layout).length,
    maxLeaves: MAX_LEAVES,
    tabsIn: (leafId) => findLeaf(workspace.layout, leafId)?.tabs.length ?? 0,
  });
}

export function updateRowDrop(x: number, y: number): void {
  const target = resolveRowTarget(x, y);
  if (target) setDropTarget(target);
  else clearDropTarget();
}

export function clearRowDrop(): void {
  clearDropTarget();
  setDragLabel("");
}

/** 拖完紧接着的那次 click 要吞掉，否则松手会顺手打开这一篇。 */
export function suppressClicks(): void {
  suppressUntil = Date.now() + 250;
}

/** 松手结算：分屏优先，其次插进目标栏。
 *  多选时只开第一篇——一次拖十篇进来会把标签条瞬间塞满。 */
export async function dropRowsInto(paths: string[], x?: number, y?: number): Promise<void> {
  const fresh = x !== undefined && y !== undefined ? resolveRowTarget(x, y) : null;
  const target = fresh ?? dropTarget();
  clearRowDrop();
  const path = paths[0];
  if (!path || !target || target.kind === "blocked") return;

  if (target.kind === "split") {
    // 先开在当前栏，再把它分出去：openNote 只认"已经存在的标签"
    await loadInto(path);
    const tab = activeTab();
    if (tab) splitWith(tab.id, target.leafId, target.side);
    return;
  }

  await loadInto(path, { leafId: target.leafId });
  const tab = activeTab();
  if (!tab) return;
  const leaf = findLeaf(workspace.layout, target.leafId);
  const index = target.kind === "insert" ? target.index : (leaf?.tabs.length ?? 0);
  moveTab(tab.id, target.leafId, index);
}
