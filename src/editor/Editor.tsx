import { createEffect } from "solid-js";
import { useMode } from "../app/modes/context";
import { focusPane, setFocusPane } from "../app/modes/store";
import type { LeafId } from "../app/modes/types";
import { vault } from "../app/vault";
import { setAssetPrefixes, setAssetRoot } from "./assets";
import { blogBuild, useBlogChange, useBlogSession } from "./hooks";

/** 一栏编辑器。主栏与副栏各一个实例，状态按 `模式:标签` 存取。
 *
 *  生命周期在 `EditorSession`，博客特有的东西（字数、自动保存、补读调度）
 *  在 `hooks.ts`。这个组件本身只剩"把 host 交给它"这一件事。 */
export function Editor(props: { leafId?: LeafId }) {
  const ctx = useMode();
  const pane = () => props.leafId ?? focusPane(ctx.id);
  let host: HTMLDivElement | undefined;

  // 图片相对路径按仓库根解析；换仓库时要跟着换。
  // 站点静态目录（`/images/x.png` → `static/images/x.png`）跟着画像一起换。
  createEffect(() => setAssetRoot(ctx.session.root));
  createEffect(() => setAssetPrefixes(vault()?.assets));

  const onChange = useBlogChange(ctx, pane);
  const build = blogBuild(ctx, pane, onChange);
  useBlogSession({ host: () => host, ctx, pane, build });

  return (
    <div
      class="editor-host"
      ref={(el) => {
        host = el;
      }}
      onFocusIn={() => setFocusPane(ctx.id, pane())}
    />
  );
}
