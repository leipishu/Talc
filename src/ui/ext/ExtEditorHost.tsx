import { Show } from "solid-js";
import { ExtEditor } from "./ExtEditor";
import { extEdit } from "./store";

/** 扩展块编辑器的挂载点。只有真的打开时才加载这一块：
 *  它把 KaTeX / Mermaid 的入口和三个面板一起带进来。 */
export function ExtEditorHost() {
  return (
    <Show keyed when={extEdit()}>
      {(edit) => <ExtEditor edit={edit} />}
    </Show>
  );
}
