import { onCleanup, onMount } from "solid-js";
import { persist } from "./modes";
import { installLinkGuard } from "./links";
import { startWatching, stopWatching } from "./watch";

/** 应用级的副作用：退出前落盘会话、拦掉链接跳转、盯着磁盘上的文件。
 *  App 只负责渲染，这些挂载/卸载细节放在这里，省得把组件撑长。 */
export function useLifecycle(): void {
  onMount(() => {
    const save = () => persist();
    window.addEventListener("beforeunload", save);
    window.addEventListener("pagehide", save);

    const unhookLinks = installLinkGuard();
    startWatching();

    onCleanup(() => {
      window.removeEventListener("beforeunload", save);
      window.removeEventListener("pagehide", save);
      unhookLinks();
      stopWatching();
    });
  });
}
