import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { Sidebar } from "../shell/Sidebar";
import { Stage } from "../shell/Stage";
import { BlogStatus } from "./BlogStatus";
import { BlogWelcome } from "./BlogWelcome";

/** 博客：侧栏 + 编辑区（标签条 + 正文 + 可折叠预览）+ 底栏。
 *  侧栏一直挂载，收起时靠 margin 滑出去，所以开合是连贯的。
 *
 *  没有仓库时先给第一屏：新建（从框架）还是打开已有。空侧栏 + 空纸
 *  对第一次用的人等于什么都没说。 */
export function BlogWorkspace() {
  const ctx = useMode();

  return (
    <Show when={ctx.session.root} fallback={<BlogWelcome />}>
      <div class="ws" classList={{ "side-off": !ctx.session.panelOpen }}>
        <Sidebar />
        <div class="ws__main">
          <Stage preview />
          <BlogStatus />
        </div>
      </div>
    </Show>
  );
}
