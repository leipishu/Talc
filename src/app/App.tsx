import { Show, createEffect } from "solid-js";
import { loadThemeCss } from "../preview/theme";
import { CommandPalette } from "../ui/CommandPalette";
import { Sidebar } from "../ui/Sidebar";
import { Rail, StatusBar, TitleBar } from "../ui/chrome";
import { theme, toastText, workMode } from "./store";
import { vault } from "./vault";
import { beginDrag } from "./useDrag";
import { useGlobalKeys } from "./useGlobalKeys";
import { Workspace } from "./Workspace";

export function App() {
  createEffect(() => {
    document.documentElement.dataset.theme = theme();
  });
  useGlobalKeys();

  createEffect(() => {
    const data = vault();
    void loadThemeCss(data?.root ?? null);
  });

  const resizeSidebar = (move: PointerEvent) => {
    const width = Math.min(420, Math.max(180, move.clientX - 46));
    document.documentElement.style.setProperty("--w-sidebar", `${width}px`);
  };

  return (
    <div class="app">
      <TitleBar />
      <div class="body">
        <Rail />
        <Show when={workMode() !== "simple"}>
          <Sidebar />
          <div
            class="resizer"
            role="separator"
            aria-orientation="vertical"
            onPointerDown={(event) => beginDrag(event, resizeSidebar)}
          />
        </Show>
        <Workspace />
      </div>
      <StatusBar />
      <CommandPalette />
      <div class="toast" classList={{ "is-on": toastText() !== "" }}>
        {toastText()}
      </div>
    </div>
  );
}
