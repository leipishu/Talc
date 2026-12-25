import { createEffect, createMemo, on, onMount } from "solid-js";

/** 标签条上的两件小事：换位时让其它标签真的挪过去，切标签时把它滚进可视区。
 *
 *  博客一条标签条、笔记每个叶子一条，但动作一模一样；选择器由调用方给，
 *  两套标签用各自的类名。 */

interface Box {
  left: number;
  width: number;
}

function reduced(): boolean {
  if (document.documentElement.dataset.motion === "reduced") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 元素此刻的 FLIP 位移；没有动画时为 0。 */
function shiftOf(el: HTMLElement): number {
  const raw = getComputedStyle(el).transform;
  if (!raw || raw === "none") return 0;
  return new DOMMatrixReadOnly(raw).e;
}

/** 元素在布局中的左边缘：把 FLIP 动画施加的 translateX 减掉。
 *  命中测试与下一次 FLIP 的基准都该用它，而不是动画中的 getBoundingClientRect。 */
export function restingLeft(el: HTMLElement): number {
  return el.getBoundingClientRect().left - shiftOf(el);
}

/** 布局盒：以滚动内容为坐标系，横向滚动不会改变它。 */
function layoutBox(el: HTMLElement, strip: HTMLElement): Box {
  const host = strip.getBoundingClientRect();
  return {
    left: restingLeft(el) - host.left + strip.scrollLeft,
    width: el.getBoundingClientRect().width,
  };
}

/** FLIP：状态一变，先按旧位置算位移，再用 WAAPI 滑到新位置。
 *
 *  基准取「布局位置」而不是动画中的位置：拖拽时落点每移动一格就会触发一次
 *  重排，如果拿动画途中的盒子当基准，位移会被重复累加、标签越飘越远。动画
 *  被打断时则从当前看到的位移接着走，不会先跳回起点。
 *  `track` 要返回可比较的原始值（字符串/数字）；用对象或数组会让 memo 每次都判不等。 */
export function useFlip(strip: () => HTMLElement | undefined, track: () => unknown): void {
  const last = new Map<string, Box>();
  const running = new WeakMap<HTMLElement, Animation>();

  const measure = (el: HTMLElement): Map<string, Box> => {
    const boxes = new Map<string, Box>();
    for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
      const id = node.dataset.tabId;
      if (id) boxes.set(id, layoutBox(node, el));
    }
    return boxes;
  };

  onMount(() => {
    const el = strip();
    if (!el) return;
    for (const [id, box] of measure(el)) last.set(id, box);
  });

  const key = createMemo(track);
  createEffect(
    on(
      key,
      () => {
        const el = strip();
        if (!el) return;
        const next = measure(el);
        const animate = !reduced();
        for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
          const id = node.dataset.tabId ?? "";
          const before = last.get(id);
          const after = next.get(id);
          if (!before || !after) continue;
          // 先读旧动画的当前位移，再取消它：下一段从"现在看到的位置"接着滑
          const current = shiftOf(node);
          const previous = running.get(node);
          if (previous) {
            previous.cancel();
            running.delete(node);
          }
          const layoutDelta = before.left - after.left;
          const dx = layoutDelta + current;
          if (!animate || Math.abs(dx) < 0.5) continue;
          // 超过一个标签宽的位移只可能是换栏或大幅重排，不做长距离滑行
          if (Math.abs(layoutDelta) > after.width + 32) continue;
          const animation = node.animate(
            [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }],
            { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
          running.set(node, animation);
          animation.addEventListener("finish", () => {
            if (running.get(node) === animation) running.delete(node);
          });
        }
        last.clear();
        for (const [id, box] of next) last.set(id, box);
      },
      { defer: true },
    ),
  );
}

/** 切标签后把当前标签滚进可视区，标签一多也不会"选中了却看不见"。
 *  `on` 是选中态的类名组合：博客是 `tab is-on`，笔记是 `ntab is-on`。
 *
 *  只在选中项变化时滚动：拖拽换位也会改变标签数量，但那时不该把条滚来滚去。
 *  只改标签条自己的 scrollLeft，不调用 scrollIntoView——后者会连带滚动祖先容器。 */
export function useReveal(
  strip: () => HTMLElement | undefined,
  active: () => string | null | undefined,
  on = "is-on",
): void {
  const selector = on
    .split(/\s+/)
    .filter(Boolean)
    .map((name) => `.${name}`)
    .join("");
  createEffect(() => {
    const id = active();
    if (!id) return;
    requestAnimationFrame(() => {
      const el = strip();
      if (!el) return;
      const target = el.querySelector<HTMLElement>(selector);
      if (!target) return;
      const box = layoutBox(target, el);
      const pad = 8;
      const left = box.left;
      const right = box.left + box.width;
      if (left < el.scrollLeft + pad) el.scrollLeft = Math.max(0, left - pad);
      else if (right > el.scrollLeft + el.clientWidth - pad) {
        el.scrollLeft = right - el.clientWidth + pad;
      }
    });
  });
}
