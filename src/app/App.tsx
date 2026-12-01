import { Show, createEffect, onCleanup, onMount } from "solid-js";
import { Dynamic } from "solid-js/web";
import { CommandPalette } from "../ui/CommandPalette";
import { Launcher } from "../ui/Launcher";
import { SettingsDialog } from "../ui/settings/SettingsDialog";
import { ContextMenu } from "../ui/shell/ContextMenu";
import { DocInfo } from "../ui/shell/DocInfo";
import { TitleBar } from "../ui/shell/TitleBar";
import { TooltipLayer } from "../ui/shell/TooltipLayer";
import { currentMode, persist, route } from "./modes";
import { ModeProvider } from "./modes/context";
import { MODES } from "./modes/registry";
import { immersive, settingsOpen, toggleImmersive } from "./settings";
import { docInfoOpen } from "./store";
import { theme, toastText } from "./store";
import { useGlobalKeys } from "./useGlobalKeys";

export function App() {
  useGlobalKeys();

  createEffect(() => {
    document.documentElement.dataset.theme = theme();
  });

  onMount(() => {
    const save = () => persist();
    window.addEventListener("beforeunload", save);
    window.addEventListener("pagehide", save);
    onCleanup(() => {
      window.removeEventListener("beforeunload", save);
      window.removeEventListener("pagehide", save);
    });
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
