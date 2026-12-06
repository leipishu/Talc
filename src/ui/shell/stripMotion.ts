import { createEffect, on, onCleanup, onMount } from "solid-js";

/** 标签条上的两件小事：换位时让其它标签真的挪过去，切标签时把它滚进可视区。
 *
 *  博客一条标签条、笔记每个叶子一条，但动作一模一样；选择器由调用方给，
 *  两套标签用各自的类名。 */

/** FLIP：状态一变，先按旧位置算位移，再用 WAAPI 滑到新位置。
 *  这样"替身插进来"时，其它标签是真的挪过去，而不是瞬移。 */
export function useFlip(strip: () => HTMLElement | undefined, track: () => unknown): void {
  const last = new Map<string, DOMRect>();

  const snapshot = () => {
    last.clear();
    const el = strip();
    if (!el) return;
    for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
      const id = node.dataset.tabId;
      if (id) last.set(id, node.getBoundingClientRect());
    }
  };

  /** 横向滚动会把整条标签一起推走，那不是"换位"，不该做位移动画：
   *  滚动时掐掉在跑的动画，再把基准重新量一遍。
   *  （打开文章时标签条会自动滚到新标签，不重新量的话下一次变化
   *  会把滚动距离当成位移，整条标签滑出去几百像素。） */
  const resync = () => {
    const el = strip();
    if (el) {
      for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
        for (const anim of node.getAnimations()) anim.cancel();
      }
    }
    snapshot();
  };

  onMount(() => {
    snapshot();
    const el = strip();
    el?.addEventListener("scroll", resync, { passive: true });
    onCleanup(() => el?.removeEventListener("scroll", resync));
  });

  createEffect(
    on(
      track,
      () => {
        const el = strip();
        if (el) {
          for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
            const before = last.get(node.dataset.tabId ?? "");
            if (!before) continue;
            const dx = before.left - node.getBoundingClientRect().left;
            // 超过一个标签宽的位移只可能是滚动或换栏，不做横向滑行
            if (Math.abs(dx) < 1 || Math.abs(dx) > node.offsetWidth + 32) continue;
            node.animate([{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }], {
              duration: 150,
              easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
            });
          }
        }
        snapshot();
      },
      { defer: true },
    ),
  );
}

/** 切标签后把当前标签滚进可视区，标签一多也不会"选中了却看不见"。
 *  `on` 是选中态的类名：博客是 `.tab`，笔记是 `.ntab`。 */
export function useReveal(
  strip: () => HTMLElement | undefined,
  track: () => unknown,
  on = "is-on",
): void {
  createEffect(() => {
    void track();
    requestAnimationFrame(() => {
      strip()?.querySelector<HTMLElement>(`.${on}`)?.scrollIntoView({ block: "nearest" });
    });
  });
}
