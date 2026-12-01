import { Show, createEffect } from "solid-js";
import { Dynamic } from "solid-js/web";
import { CommandPalette } from "../ui/CommandPalette";
import { Launcher } from "../ui/Launcher";
import { SettingsDialog } from "../ui/settings/SettingsDialog";
import { ContextMenu } from "../ui/shell/ContextMenu";
import { DocInfo } from "../ui/shell/DocInfo";
import { TitleBar } from "../ui/shell/TitleBar";
import { TooltipLayer } from "../ui/shell/TooltipLayer";
import { currentMode, route } from "./modes";
import { ModeProvider } from "./modes/context";
import { MODES } from "./modes/registry";
import { immersive, settingsOpen, toggleImmersive } from "./settings";
import { docInfoOpen } from "./store";
import { theme, toastText } from "./store";
import { useGlobalKeys } from "./useGlobalKeys";
import { useLifecycle } from "./lifecycle";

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
            <Show when={docInfoOpen()}>
              <DocInfo />
            </Show>
          </ModeProvider>
        )}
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
