import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { pickTool } from "../../app/modes/tool";
import { beginDrag } from "../../app/useDrag";
import { PaperEmpty } from "../shell/PaperEmpty";
import { EditorSurface } from "../editor/EditorSurface";
import { Panel } from "../shell/Panel";
import { ToolRail } from "../shell/ToolRail";
import { Aside } from "./Aside";

/** 笔记：左工具条 + 左栏 + 纸 + 右侧反链/大纲/属性。 */
export function NotesWorkspace() {
  const ctx = useMode();
  const tool = () => pickTool(ctx.def, ctx.session.tool);

  const resize = (move: PointerEvent) => {
    ctx.patch({ panelWidth: Math.min(420, Math.max(200, move.clientX - 44)) });
  };

  return (
    <div class="ws">
      <ToolRail />
      <Show when={ctx.session.panelOpen && tool()}>
        {(active) => (
          <>
            <Panel tool={active()} />
            <div
              class="resizer"
              role="separator"
              aria-orientation="vertical"
              onPointerDown={(event) => beginDrag(event, resize)}
            />
          </>
        )}
      </Show>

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
