import { createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { ROW } from "./rows";

/** 固定行高虚拟滚动：5000 条目录只渲染可视区那三十来行。
 *  上下各留 6 行余量，快速滚动时不会露出空白。 */
export function useVirtual(count: () => number) {
  let el: HTMLDivElement | undefined;
  const [scrollTop, setScrollTop] = createSignal(0);
  const [height, setHeight] = createSignal(480);

  const bind = (node: HTMLDivElement): void => {
    el = node;
  };

  onMount(() => {
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setHeight(entry.contentRect.height);
    });
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });

  const start = createMemo(() => Math.max(0, Math.floor(scrollTop() / ROW) - 6));
  const end = createMemo(() => Math.min(count(), Math.ceil((scrollTop() + height()) / ROW) + 6));

  /** 键盘移动时把目标行滚进视口。 */
  const ensure = (index: number): void => {
    if (!el) return;
    const top = index * ROW;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight;
  };

  return { bind, scrollTop, setScrollTop, start, end, ensure };
}
