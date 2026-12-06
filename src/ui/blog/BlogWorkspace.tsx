import { useMode } from "../../app/modes/context";
import { Sidebar } from "../shell/Sidebar";
import { Stage } from "../shell/Stage";
import { BlogStatus } from "./BlogStatus";

/** 博客：侧栏 + 编辑区（标签条 + 正文 + 可折叠预览）+ 底栏。
 *  侧栏一直挂载，收起时靠 margin 滑出去，所以开合是连贯的。 */
export function BlogWorkspace() {
  const ctx = useMode();

  return (
    <div class="ws" classList={{ "side-off": !ctx.session.panelOpen }}>
      <Sidebar />
      <div class="ws__main">
        <Stage preview />
        <BlogStatus />
      </div>
    </div>
  );
}
