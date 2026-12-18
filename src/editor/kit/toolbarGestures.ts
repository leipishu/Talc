import { createEffect, createSignal, on, onCleanup } from "solid-js";
import { settings, updateSettings } from "../../app/settings";
import { stepScale } from "./toolbarDock";
import { toolbarClickSuppressed } from "./toolbarDrag";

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

/** 悬停 1 秒才伸出拖动把手：平时不占地方，也不抢按钮的点击；离开或松手就收回 */
export function createGrip(dragging: () => boolean) {
  const [shown, setShown] = createSignal(false);
  let timer = 0;
  const arm = (): void => {
    window.clearTimeout(timer);
    if (dragging()) return;
    timer = window.setTimeout(() => setShown(true), 1000);
  };
  const disarm = (): void => {
    window.clearTimeout(timer);
    if (!dragging()) setShown(false);
  };
  createEffect(
    on(dragging, (active) => {
      if (!active) setShown(false);
    }),
  );
  onCleanup(() => window.clearTimeout(timer));
  return { on: shown, arm, disarm };
}

/** 滚轮调大小 + 拖完吞掉那一次 click：都必须在根节点上直接监听
 *  （滚轮要非 passive 才能拦住页面滚动，click 要捕获阶段才能先于按钮）。 */
export function bindGestures(node: HTMLElement): () => void {
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const current = settings().editor.toolbarScale;
    const next = stepScale(current, event.deltaY);
    if (next !== current) updateSettings({ editor: { toolbarScale: next } });
  };
  const onClick = (event: MouseEvent): void => {
    if (!toolbarClickSuppressed()) return;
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
