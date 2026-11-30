import { Show } from "solid-js";
import { Editor } from "../editor/Editor";
import { Preview } from "../preview/Preview";
import { Properties } from "../ui/Properties";
import { Tabs } from "../ui/chrome";
import { mode, workMode } from "./store";
import { beginDrag } from "./useDrag";

export function Workspace() {
  let panes: HTMLDivElement | undefined;

  const resizeSplit = (move: PointerEvent) => {
    if (!panes) return;
    const rect = panes.getBoundingClientRect();
    const percent = ((move.clientX - rect.left) / rect.width) * 100;
    panes.style.setProperty("--split", `${Math.min(76, Math.max(24, percent))}%`);
  };

  const showChrome = () => workMode() !== "simple";

  return (
    <main class="workspace">
      <Show when={showChrome()}>
        <Tabs />
      </Show>
      <div class="panes" data-mode={mode()} ref={panes}>
        <section class="pane pane--editor">
          <Show when={mode() === "live" && showChrome()}>
            <Properties />
          </Show>
          <Editor />
        </section>

        <div
          class="splitter"
          role="separator"
          aria-orientation="vertical"
          onPointerDown={(event) => beginDrag(event, resizeSplit)}
        />

        <Preview />
      </div>
    </main>
  );
}
