import { createSignal } from "solid-js";
import { settings, updateSettings } from "../../app/settings";
import { stepScale } from "./toolbarDock";
import { toolbarClickSuppressed } from "./toolbarDrag";

/** 拖动修饰键（Alt / ⌘）是否按住。按住时整条工具栏进入可拖态：
 *  不靠悬停时机，按钮位置固定，从根上消除"把手伸出挤动按钮"的误触。 */
const [dragModifier, setDragModifier] = createSignal(false);
export function isDragModifierHeld(): boolean {
  return dragModifier();
}

/** 全局跟踪修饰键，仅驱动"可拖态"的视觉反馈（真正的拖动判定在 pointerdown 时读
 *  event.altKey/metaKey，不受这里的时序影响）。keydown/keyup 同步，失焦延迟一帧清除：
 *  Windows 上按 Alt 会先触发 window blur（激活菜单栏），同步清除会把仍按着的 Alt 误判为松开。 */
export function trackDragModifier(): () => void {
  let blurTimer = 0;
  const sync = (event: KeyboardEvent): void => {
    window.clearTimeout(blurTimer);
    setDragModifier(event.altKey || event.metaKey);
  };
  const release = (): void => {
    blurTimer = window.setTimeout(() => setDragModifier(false), 120);
  };
  window.addEventListener("keydown", sync);
  window.addEventListener("keyup", sync);
  window.addEventListener("blur", release);
  return () => {
    window.clearTimeout(blurTimer);
    window.removeEventListener("keydown", sync);
    window.removeEventListener("keyup", sync);
    window.removeEventListener("blur", release);
    setDragModifier(false);
  };
}

/** 博客的属性条在格式栏上方：竖排停靠时把它占的高度写进 --tb-top，落点只算属性条以下 */
export function trackTopInset(node: HTMLElement, apply: (value: number) => void): () => void {
  const prev = node.previousElementSibling;
  if (!(prev instanceof HTMLElement) || !prev.classList.contains("propsbar")) return () => {};
  const update = (): void => apply(prev.getBoundingClientRect().height);
  update();
  if (typeof ResizeObserver === "undefined") return () => {};
  const observer = new ResizeObserver(update);
  observer.observe(prev);
  return () => observer.disconnect();
}

/** 滚轮调大小 + 吞掉两类 click（都必须在根节点捕获阶段先于按钮）：
 *  · 拖完紧接着的那次 click —— 松手不该顺手点到按钮；
 *  · 修饰键按住时的 click —— 按 Alt 拖动经过按钮，不该触发格式命令。 */
export function bindGestures(node: HTMLElement): () => void {
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const current = settings().editor.toolbarScale;
    const next = stepScale(current, event.deltaY);
    if (next !== current) updateSettings({ editor: { toolbarScale: next } });
  };
  const onClick = (event: MouseEvent): void => {
    if (!toolbarClickSuppressed() && !event.altKey && !event.metaKey && !dragModifier()) return;
    event.stopPropagation();
    event.preventDefault();
  };
  node.addEventListener("wheel", onWheel, { passive: false });
  node.addEventListener("click", onClick, true);
  return () => {
    node.removeEventListener("wheel", onWheel);
    node.removeEventListener("click", onClick, true);
  };
}
