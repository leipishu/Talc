import { Show, createEffect, onCleanup, onMount } from "solid-js";
import { Dynamic } from "solid-js/web";
import { CommandPalette } from "../ui/CommandPalette";
import { Launcher } from "../ui/Launcher";
import { TitleBar } from "../ui/shell/TitleBar";
import { currentMode, persist, route } from "./modes";
import { ModeProvider } from "./modes/context";
import { MODES } from "./modes/registry";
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
    onCleanup(() => window.removeEventListener("beforeunload", save));
  });

  const def = () => {
    const id = currentMode();
    return id ? MODES[id] : null;
  };

  return (
    <div class="app" classList={{ "app--home": route() === "home" }}>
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
            <Dynamic component={mode.Status} />
          </ModeProvider>
        )}
      </Show>

      <CommandPalette />
      <div class="toast" classList={{ "is-on": toastText() !== "" }}>
        {toastText()}
      </div>
    </div>
  );
}
