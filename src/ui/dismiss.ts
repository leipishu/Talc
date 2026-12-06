import { onCleanup, onMount } from "solid-js";

interface DismissOptions {
  /** 点在这些元素里不算"点空白"：浮层自己、以及触发它的按钮 */
  keep?: () => (Element | null | undefined)[];
  /** 只在浮层开着时才处理，关着的时候一次判断就返回 */
  active?: () => boolean;
}

/** 浮层通用的「点别处收起」。
 *
 *  用捕获阶段的 `pointerdown`，不是冒泡的 `click`：列表行、标签条、卡片这些
 *  地方为了自己的选中与拖拽会 `stopPropagation`，冒泡的监听根本收不到，菜单
 *  就一直挂在那里。捕获阶段先于目标元素执行，谁也拦不住。`pointerdown` 也比
 *  `click` 早一拍，手感更跟手。
 *
 *  顺带接住 Esc 与窗口失焦：点不到窗口的时候（切到别的应用）也该收起。
 *  调用方只负责给"关掉"这一个动作，怎么关是它自己的事。 */
export function useDismiss(close: () => void, options: DismissOptions = {}): void {
  onMount(() => {
    const onDown = (event: PointerEvent): void => {
      if (options.active && !options.active()) return;
      const target = event.target as Node | null;
      if (!target) return;
      for (const element of options.keep?.() ?? []) {
        if (element?.contains(target)) return;
      }
      close();
    };

    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    onCleanup(() => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    });
  });
}
