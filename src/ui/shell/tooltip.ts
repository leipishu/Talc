/** 自绘 tooltip 的控制器：接管 title，悬停延时弹出，锚点失效即收。
 *
 *  历史实现有三个洞，都在这套里补上：
 *
 *  1. **气泡钉在窗口左上角。** 旧代码在 380ms 后才读 `getBoundingClientRect`，
 *     而这段时间里 Solid 完全可能把那个按钮重新渲染掉（文件树刷新、搜索结果更新、
 *     面板切换）。脱离文档的节点矩形是全 0，夹紧后就落在 (8, 8)。
 *     现在弹出前先查 `isConnected` 与尺寸，量不到就不弹。
 *  2. **要过一会儿才关。** 旧代码只认 `mouseout`，被删掉的节点不会再发事件；
 *     指针移出窗口、点按钮、切窗口同理。现在锚点脱离文档由 MutationObserver 兜住，
 *     指针离开窗口 / 滚动 / 按下 / 失焦 / Esc 一律直接收。
 *  3. **子元素上闪。** `mouseout` 会从子节点冒泡上来，旧代码据此判定"离开了"。
 *     现在用 `relatedTarget` 判断是否还在同一个锚点内部，进出子元素不重排。
 *
 *  位置只写 left/top（不参与过渡），水平居中交给 CSS 的 translate(-50%)；
 *  落点规则在 `./tooltipPlace`，有单测。
 */

import { placeTooltip } from "./tooltipPlace";

const SHOW_DELAY = 380;
const HIDE_DELAY = 90;

interface TipState {
  bubble: HTMLDivElement;
  /** 当前锚点；排着弹出计时的那一个也算，这样中途回到它可以直接取消收起 */
  anchor: HTMLElement | null;
  showTimer: number;
  hideTimer: number;
}

type Binding = [EventTarget, string, EventListener, (AddEventListenerOptions | boolean)?];

/** 把原生 title 收编成 data-tip。保留 aria-label 的既有写法，不在这里补名。 */
function adopt(el: Element): void {
  const text = el.getAttribute("title");
  if (text === null) return;
  if (text) el.setAttribute("data-tip", text);
  el.removeAttribute("title");
}

function adoptTree(root: Element): void {
  adopt(root);
  for (const el of root.querySelectorAll("[title]")) adopt(el);
}

function anchorOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>("[data-tip]");
  return el && el.dataset.tip ? el : null;
}

function cancelShow(state: TipState): void {
  if (!state.showTimer) return;
  window.clearTimeout(state.showTimer);
  state.showTimer = 0;
}

function cancelHide(state: TipState): void {
  if (!state.hideTimer) return;
  window.clearTimeout(state.hideTimer);
  state.hideTimer = 0;
}

/** 立刻收起：停掉两个计时，清锚点，撤显示态。 */
function dismiss(state: TipState): void {
  cancelShow(state);
  cancelHide(state);
  state.anchor = null;
  state.bubble.classList.remove("is-on");
  state.bubble.setAttribute("aria-hidden", "true");
}

/** 量一次、摆一次。锚点不在文档里或量不到尺寸时返回 false，调用方放弃弹出。 */
function place(state: TipState, anchor: HTMLElement): boolean {
  if (!anchor.isConnected) return false;
  const box = anchor.getBoundingClientRect();
  const spot = placeTooltip({
    anchor: box,
    tip: { width: state.bubble.offsetWidth, height: state.bubble.offsetHeight },
    viewport: { width: window.innerWidth, height: window.innerHeight },
  });
  if (!spot) return false;
  state.bubble.style.left = `${spot.left}px`;
  state.bubble.style.top = `${spot.top}px`;
  state.bubble.dataset.side = spot.side;
  // 入场位移跟着落点方向走：在锚点下方就从上面 2px 落下，在上方就反过来
  state.bubble.style.setProperty("--tip-shift", spot.side === "top" ? "2px" : "-2px");
  return true;
}

function reveal(state: TipState, anchor: HTMLElement): boolean {
  const text = anchor.dataset.tip;
  if (!text) return false;
  state.bubble.textContent = text;
  if (!place(state, anchor)) return false;
  state.bubble.classList.add("is-on");
  state.bubble.setAttribute("aria-hidden", "false");
  return true;
}

function scheduleShow(state: TipState, anchor: HTMLElement): void {
  cancelShow(state);
  state.anchor = anchor;
  state.showTimer = window.setTimeout(() => {
    state.showTimer = 0;
    if (state.anchor !== anchor || !anchor.isConnected) return;
    reveal(state, anchor);
  }, SHOW_DELAY);
}

function scheduleHide(state: TipState): void {
  cancelShow(state);
  if (!state.bubble.classList.contains("is-on")) {
    dismiss(state);
    return;
  }
  cancelHide(state);
  state.hideTimer = window.setTimeout(() => dismiss(state), HIDE_DELAY);
}

function onOver(state: TipState, event: PointerEvent): void {
  if (event.pointerType === "touch") return;
  const next = anchorOf(event.target);
  if (!next) return;
  if (next === state.anchor) {
    cancelHide(state);
    return;
  }
  cancelHide(state);
  cancelShow(state);
  state.anchor = next;
  // 已经亮着的时候换锚点：直接换文案，不重新等 380ms，扫过一排按钮才跟手
  if (state.bubble.classList.contains("is-on")) {
    if (!reveal(state, next)) dismiss(state);
    return;
  }
  scheduleShow(state, next);
}

function onOut(state: TipState, event: PointerEvent): void {
  const from = anchorOf(event.target);
  if (!from || from !== state.anchor) return;
  if (anchorOf(event.relatedTarget) === from) return;
  scheduleHide(state);
}

function onAttribute(state: TipState, record: MutationRecord): void {
  const target = record.target;
  if (!(target instanceof HTMLElement)) return;
  if (record.attributeName === "title") {
    adopt(target);
    return;
  }
  if (target !== state.anchor) return;
  // 文案被改掉（"已修改"这类动态 title）：没亮着就等计时，亮着就跟着换
  if (!target.dataset.tip) {
    dismiss(state);
    return;
  }
  if (state.bubble.classList.contains("is-on") && !reveal(state, target)) dismiss(state);
}

function onChildren(state: TipState, record: MutationRecord): void {
  // 锚点被重新渲染掉：不会再收到 pointerout，只能在这里收
  if (state.anchor && !state.anchor.isConnected) dismiss(state);
  for (const node of record.addedNodes) {
    if (node instanceof Element) adoptTree(node);
  }
}

/** 一次 MutationObserver 兼两件事：新节点的 title 转 data-tip、锚点是否还活着。 */
function watchDom(state: TipState): () => void {
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") onAttribute(state, record);
      else onChildren(state, record);
    }
  });
  adoptTree(document.body);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["title", "data-tip"],
  });
  return () => observer.disconnect();
}

function bind(state: TipState): () => void {
  const close = () => dismiss(state);
  const onKey = (event: Event) => {
    if ((event as KeyboardEvent).key === "Escape") dismiss(state);
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") dismiss(state);
  };

  const table: Binding[] = [
    [document, "pointerover", (event) => onOver(state, event as PointerEvent)],
    [document, "pointerout", (event) => onOut(state, event as PointerEvent)],
    [document, "pointerdown", close, true],
    [document, "keydown", onKey, true],
    [document, "visibilitychange", onVisibility],
    [document.documentElement, "pointerleave", close],
    [window, "blur", close],
    [window, "resize", close],
    [window, "scroll", close, true],
    [window, "wheel", close, { passive: true }],
  ];

  for (const [target, type, handler, options] of table) {
    target.addEventListener(type, handler, options);
  }
  return () => {
    for (const [target, type, handler, options] of table) {
      target.removeEventListener(type, handler, options);
    }
  };
}

export interface TooltipHandle {
  destroy: () => void;
}

export function mountTooltip(): TooltipHandle {
  // 开发态热更新可能留下上一份气泡，先清掉
  for (const stray of document.querySelectorAll(".tip")) stray.remove();

  const bubble = document.createElement("div");
  bubble.className = "tip";
  bubble.setAttribute("role", "tooltip");
  bubble.setAttribute("aria-hidden", "true");
  document.body.appendChild(bubble);

  const state: TipState = { bubble, anchor: null, showTimer: 0, hideTimer: 0 };
  const stopDom = watchDom(state);
  const stopEvents = bind(state);

  return {
    destroy() {
      stopEvents();
      stopDom();
      dismiss(state);
      bubble.remove();
    },
  };
}
