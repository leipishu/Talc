import { Show, Suspense, createEffect, lazy } from "solid-js";
import { Dynamic } from "solid-js/web";
import { CommandPalette } from "../ui/CommandPalette";
import { Launcher } from "../ui/Launcher";
import { SettingsDialog } from "../ui/settings/SettingsDialog";
import { ContextMenu } from "../ui/shell/ContextMenu";
import { TitleBar } from "../ui/shell/TitleBar";
import { TooltipLayer } from "../ui/shell/TooltipLayer";
import { currentMode, route } from "./modes";
import { ModeProvider } from "./modes/context";
import { MODES } from "./modes/registry";
import { immersive, settingsOpen, toggleImmersive } from "./settings";
import { theme, toastText } from "./store";
import { useGlobalKeys } from "./useGlobalKeys";
import { useLifecycle } from "./lifecycle";

/** 笔记模式有自己的外壳，整块按需加载：博客用户永远不会下载它。 */
const NotesApp = lazy(() =>
  import("../notes/NotesApp").then((module) => ({ default: module.NotesApp })),
);

/** 工作区是按需加载的（见 modes/registry）：chunk 在路上时先撑住外壳，
 *  免得整条顶栏跟着闪一下。窗口此时已经画好，用户看到的只是「纸还没铺开」。 */
function WorkspaceFallback() {
  return (
    <>
      <TitleBar />
      <div class="ws">
        <div class="stage" />
      </div>
    </>
  );
}

/** 博客 / 简单 / 启动台共用的外壳。笔记模式不走这里。 */
function SharedShell() {
  const def = () => {
    const id = currentMode();
    return id ? MODES[id] : null;
  };

  return (
    <Suspense fallback={<WorkspaceFallback />}>
      <Show
        keyed
        when={def()}
        fallback={
          <>
            <TitleBar />
            <Launcher />
          </>
        }
      >
        {(mode) => (
          <ModeProvider def={mode}>
            <TitleBar />
            <Dynamic component={mode.Workspace} />
          </ModeProvider>
        )}
      </Show>
    </Suspense>
  );
}

export function App() {
  useGlobalKeys();
  useLifecycle();

  createEffect(() => {
    document.documentElement.dataset.theme = theme();
  });

  return (
    <div
      class="app"
      classList={{
        "app--home": route() === "home",
        "app--notes": route() === "notes",
        "is-immersive": immersive(),
      }}
    >
      <Show when={route() === "notes"} fallback={<SharedShell />}>
        <Suspense fallback={<div class="napp napp--boot" data-app="notes" />}>
          <NotesApp />
        </Suspense>
      </Show>

      <Show when={immersive()}>
        <button class="immersive-exit" title="退出沉浸写作 Esc" onClick={toggleImmersive}>
          退出沉浸
        </button>
      </Show>

      <Show when={settingsOpen()}>
        <SettingsDialog />
      </Show>
      <TooltipLayer />
      <ContextMenu />
      <CommandPalette />
      <div class="toast" classList={{ "is-on": toastText() !== "" }}>
        {toastText()}
      </div>
    </div>
  );
}
