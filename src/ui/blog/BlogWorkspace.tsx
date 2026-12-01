import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { PaperEmpty } from "../shell/PaperEmpty";
import { EditorSurface } from "../editor/EditorSurface";
import { Preview } from "../../preview/Preview";
import { Sidebar } from "../shell/Sidebar";
import { Splitter } from "../shell/Splitter";

/** 博客：侧栏 + 纸 + 常驻预览。
 *  侧栏一直挂载，收起时靠 margin 滑出去，所以开合是连贯的。 */
export function BlogWorkspace() {
  const ctx = useMode();

  return (
    <div class="ws" classList={{ "side-off": !ctx.session.panelOpen }}>
      <Sidebar />

      <main class="paper">
        <EditorSurface />
        <PaperEmpty />
      </main>

      <Show when={ctx.session.view === "source"}>
        <Splitter
          width={() => ctx.session.preview}
          onResize={(width) => ctx.patch({ preview: width })}
        />
        <Preview width={() => ctx.session.preview} />
      </Show>
    </div>
  );
}
