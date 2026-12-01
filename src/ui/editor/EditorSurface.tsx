import { Show, type JSX } from "solid-js";
import { useMode } from "../../app/modes/context";
import { Editor } from "../../editor/Editor";
import { Toolbar } from "./Toolbar";

/** 纸的组成：格式栏（所见即所得）→ 文章抬头 → 编辑器。 */
export function EditorSurface(props: { above?: JSX.Element }) {
  const ctx = useMode();

  return (
    <>
      <Show when={ctx.session.view === "wysiwyg"}>
        <Toolbar />
      </Show>
      {props.above}
      <Editor />
    </>
  );
}
