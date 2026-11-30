import { createEffect } from "solid-js";
import { CommandPalette } from "../ui/CommandPalette";
import { Sidebar } from "../ui/Sidebar";
import { Rail, StatusBar, TitleBar } from "../ui/chrome";
import { theme, toastText } from "./store";
import { beginDrag } from "./useDrag";
import { useGlobalKeys } from "./useGlobalKeys";
import { Workspace } from "./Workspace";

export function App() {
  createEffect(() => {
    document.documentElement.dataset.theme = theme();
  });
  useGlobalKeys();

  const resizeSidebar = (move: PointerEvent) => {
    const width = Math.min(420, Math.max(180, move.clientX - 46));
    document.documentElement.style.setProperty("--w-sidebar", `${width}px`);
  };

  return (
    <div class="app">
      <TitleBar />
      <div class="body">
        <Rail />
        <Sidebar />
        <div
          class="resizer"
          role="separator"
          aria-orientation="vertical"
          onPointerDown={(event) => beginDrag(event, resizeSidebar)}
        />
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
