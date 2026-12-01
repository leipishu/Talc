import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { Editor } from "../../editor/Editor";
import { Toolbar } from "./Toolbar";

/** 纸的组成：格式栏（所见即所得）→ 编辑器。
 *  front-matter 已经搬到标题栏浮层，正文上方不再有横条。 */
export function EditorSurface() {
  const ctx = useMode();

  return (
    <>
      <Show when={ctx.session.view === "wysiwyg"}>
        <Toolbar />
      </Show>
      <Editor />
    </>
  );
}
