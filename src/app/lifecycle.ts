import { onCleanup, onMount } from "solid-js";
import { flushAutosave } from "./autosave";
import { persist } from "./modes";
import { installLinkGuard } from "./links";
import { prefetchChunks } from "./preload";
import { startWatching, stopWatching } from "./watch";

/** 应用级的副作用：退出前落盘会话与攒着的自动保存、拦掉链接跳转、盯着磁盘上的文件。
 *  App 只负责渲染，这些挂载/卸载细节放在这里，省得把组件撑长。 */
export function useLifecycle(): void {
  onMount(() => {
    // 会话与"攒着还没写盘的正文"一起落：自动保存有 1–5 秒防抖，
    // 这段时间里关窗就是丢字，和笔记模式一样要兜一道。
    const save = () => {
      persist();
      flushAutosave();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    window.addEventListener("beforeunload", save);
    window.addEventListener("pagehide", save);
    window.addEventListener("blur", save);
    document.addEventListener("visibilitychange", onHide);

    const unhookLinks = installLinkGuard();

    // 外部改动检测是 2 秒一轮的兜底，本来就不急；先让首帧画完再开表。
    const watchTimer = window.setTimeout(startWatching, 600);
    // 首帧之后把编辑器、面板的 chunk 提前取回来（浏览器空闲时才动手）
    prefetchChunks();

    onCleanup(() => {
      window.removeEventListener("beforeunload", save);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("blur", save);
      document.removeEventListener("visibilitychange", onHide);
      window.clearTimeout(watchTimer);
      unhookLinks();
      stopWatching();
    });
  });
}
