import { Show, createEffect } from "solid-js";
import { useMode } from "../../app/modes/context";
import { vault } from "../../app/vault";
import { setAssetPrefixes, setAssetRoot } from "../../editor/assets";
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
  // 资源根与静态目录前缀在博客外壳挂载时就设置好：工作台恢复为活动标签页时没有编辑器挂载，
  // 不提前设置的话封面图会按错误的根路径去取，表现为整页「无法预览」。
  createEffect(() => setAssetRoot(ctx.session.root));
  createEffect(() => setAssetPrefixes(vault()?.assets));

  return (
    <Show when={ctx.session.root} fallback={<BlogWelcome />}>
      <div class="ws" classList={{ "side-off": !ctx.session.panelOpen }}>
        <Sidebar />
        <div class="ws__main">
          <Stage />
          <BlogStatus />
        </div>
      </div>
    </Show>
  );
}
