import { createSignal, onCleanup, onMount } from "solid-js";

/** 量元素宽度：窗格与编辑区都靠它决定"并排还是上下"。 */
export function useWidth(ref: () => HTMLElement | undefined) {
  const [width, setWidth] = createSignal(1200);
  onMount(() => {
    const el = ref();
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });
  return width;
}
