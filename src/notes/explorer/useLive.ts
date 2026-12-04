import { onCleanup, onMount } from "solid-js";
import { refreshTree } from "../fileOps";

/** 没有文件监听之前，"外面改了磁盘"只有这几个时机能被看见：
 *  窗口重新获得焦点、页面从后台回到前台。 */
export function useLiveRefresh(): void {
  onMount(() => {
    const refresh = (): void => refreshTree();
    const onVisible = (): void => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    onCleanup(() => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    });
  });
}

/** 点别处 / 窗口失焦 / Esc 关掉浮层。 */
export function useDismiss(close: () => void): void {
  onMount(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    onCleanup(() => {
      window.removeEventListener("click", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    });
  });
}
