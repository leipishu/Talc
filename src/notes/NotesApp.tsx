import { Show, createEffect, onCleanup, onMount } from "solid-js";
import { setAssetRoot } from "../editor/assets";
import { FileExplorer } from "./explorer/FileExplorer";
import { TrashPanel } from "./explorer/TrashPanel";
import { flushSaves, loadInto, openVault } from "./io";
import { DEMO_ROOT, joinPath } from "./fs";
import { useNotesKeys } from "./keys";
import { startConflictWatch, stopConflictWatch } from "./store/conflicts";
import { PaneGrid } from "./layout/PaneGrid";
import { Ribbon } from "./shell/Ribbon";
import { StatusBar } from "./shell/StatusBar";
import { TopBar } from "./shell/TopBar";
import { Welcome } from "./shell/Welcome";
import { persistNow, workspace } from "./store/workspace";
import { isDesktop } from "../ipc";
import "./styles/notes.css";

function isDemo(): boolean {
  return new URLSearchParams(window.location.search).get("demo") === "1";
}

/** 笔记模式的根。与博客模式不共享外壳：顶栏、活动条、状态栏都在这里装配。
 *
 *  路由在 `App.tsx` 处就分叉，所以这里拿不到 `ModeProvider`，也不应该拿到——
 *  笔记的会话、面板、快捷键全部自成一套。 */
export function NotesApp() {
  useNotesKeys();

  // 图片相对路径按库根解析；换库时跟着换
  createEffect(() => setAssetRoot(workspace.vault));

  onMount(() => {
    startConflictWatch();
    onCleanup(() => stopConflictWatch());

    // 浏览器预览：`?demo=1` 直接挂内存示例库，并顺手打开第一篇，方便不启桌面壳就能看界面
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

  return (
    <div class="napp" data-app="notes">
      <TopBar />

      <Show when={workspace.vault} fallback={<Welcome />}>
        <div class="napp__body">
          <Ribbon />

          <Show when={workspace.left.open}>
            <aside class="nside" style={{ width: `${workspace.left.width}px` }}>
              <Show when={workspace.left.view === "trash"} fallback={<FileExplorer />}>
                <TrashPanel />
              </Show>
            </aside>
          </Show>

          <main class="nmain">
            <PaneGrid />
          </main>
        </div>

        <Show when={workspace.statusBar}>
          <StatusBar />
        </Show>
      </Show>
    </div>
  );
}
