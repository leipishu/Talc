import { Show, Suspense, createEffect } from "solid-js";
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

export function App() {
  useGlobalKeys();
  useLifecycle();

  createEffect(() => {
    document.documentElement.dataset.theme = theme();
  });

  const def = () => {
    const id = currentMode();
    return id ? MODES[id] : null;
  };

  return (
    <div class="app" classList={{ "app--home": route() === "home", "is-immersive": immersive() }}>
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
