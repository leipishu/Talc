import { onCleanup, onMount } from "solid-js";
import { isDesktop } from "../ipc";
import { DEMO_ROOT, joinPath } from "./fs";
import { flushSaves, loadInto, openVault } from "./io";
import { startConflictWatch, stopConflictWatch } from "./store/conflicts";
import { persistNow, workspace } from "./store/workspace";

function isDemo(): boolean {
  return new URLSearchParams(window.location.search).get("demo") === "1";
}

/** 笔记外壳的生命周期：外部改动轮询、示例库自启、离开前落盘。
 *
 *  从 `NotesApp` 里抽出来纯粹是因为它长：组件只该描述"长什么样"，
 *  "什么时候存盘"是另一件事。 */
export function useNotesLifecycle(): void {
  onMount(() => {
    startConflictWatch();
    onCleanup(() => stopConflictWatch());

    // 浏览器预览：`?demo=1` 直接挂内存示例库，并顺手打开第一篇
    if (!isDesktop && !workspace.vault && isDemo()) {
      openVault(DEMO_ROOT);
      void loadInto(joinPath(DEMO_ROOT, "开始这里.md"));
    }

    const flush = (): void => {
      persistNow();
      flushSaves();
    };
    // 关窗、切到别的应用、页面被隐藏，都先把攒着的改动落盘
    const onHide = (): void => {
      if (document.visibilityState === "hidden") flush();
    };

    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    window.addEventListener("blur", flush);
    document.addEventListener("visibilitychange", onHide);
    onCleanup(() => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("blur", flush);
      document.removeEventListener("visibilitychange", onHide);
    });
  });
}
