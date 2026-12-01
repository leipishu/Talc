import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { pickTool } from "../../app/modes/tool";
import { beginDrag } from "../../app/useDrag";
import { PaperEmpty } from "../shell/PaperEmpty";
import { EditorSurface } from "../editor/EditorSurface";
import { Preview } from "../../preview/Preview";
import { Panel } from "../shell/Panel";
import { ToolRail } from "../shell/ToolRail";
import { MetaBar } from "./MetaBar";

/** 博客：工具条 + 左栏 + 纸 + 常驻预览。 */
export function BlogWorkspace() {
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
        <EditorSurface above={<MetaBar />} />
        <PaperEmpty />
      </main>

      <Show when={ctx.session.view === "source"}>
        <Preview />
      </Show>
    </div>
  );
}
