import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { PaperEmpty } from "../shell/PaperEmpty";
import { EditorSurface } from "../editor/EditorSurface";
import { Sidebar } from "../shell/Sidebar";
import { Aside } from "./Aside";

/** 笔记：侧栏 + 纸 + 右侧反链/大纲/属性。 */
export function NotesWorkspace() {
  const ctx = useMode();

  return (
    <div class="ws" classList={{ "side-off": !ctx.session.panelOpen }}>
      <Sidebar />

      <main class="paper">
        <EditorSurface />
        <PaperEmpty />
      </main>

      <Show when={ctx.session.asideOpen}>
        <Aside />
      </Show>
    </div>
  );
}
