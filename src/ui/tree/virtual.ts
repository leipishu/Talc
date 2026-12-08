import { createMemo, createSignal, onCleanup, onMount } from "solid-js";

/** 固定行高虚拟滚动：几千条目录只渲染可视区那几十行。
 *  上下各留 6 行余量，快速滚动时不会露出空白。
 *
 *  `row` 必须与 CSS 里那一行的实际高度一致（笔记 26px、文章库 28px），
 *  位移、可见区间、总高度全靠它换算；对不上就会露白或跳行。 */
export function useVirtual(count: () => number, row: () => number) {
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

  const start = createMemo(() => Math.max(0, Math.floor(scrollTop() / row()) - 6));
  const end = createMemo(() => Math.min(count(), Math.ceil((scrollTop() + height()) / row()) + 6));

  /** 键盘移动时把目标行滚进视口。 */
  const ensure = (index: number): void => {
    if (!el) return;
    const top = index * row();
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + row() > el.scrollTop + el.clientHeight) {
      el.scrollTop = top + row() - el.clientHeight;
    }
  };

  return { bind, scrollTop, setScrollTop, start, end, ensure };
}
