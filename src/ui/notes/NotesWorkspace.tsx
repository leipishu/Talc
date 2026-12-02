import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { Sidebar } from "../shell/Sidebar";
import { Stage } from "../shell/Stage";
import { Aside } from "./Aside";

/** 笔记：侧栏 + 编辑区 + 右侧反链/大纲/属性。 */
export function NotesWorkspace() {
  const ctx = useMode();

  return (
    <div class="ws" classList={{ "side-off": !ctx.session.panelOpen }}>
      <Sidebar />
      <Stage />

      <Show when={ctx.session.asideOpen}>
        <Aside />
      </Show>
    </div>
  );
}
