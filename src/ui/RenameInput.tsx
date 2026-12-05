import { createSignal } from "solid-js";
import { renameFile } from "../app/document";
import { setRenaming } from "../app/fileOps";

/** 原地改名：回车提交，Esc 放弃，失焦也算提交。
 *  文章库与文件树的外壳各传自己的样式类，行为只有这一套。 */
export function RenameInput(props: { path: string; initial: string; class: string }) {
  const [draft, setDraft] = createSignal(props.initial);

  const commit = async () => {
    const value = draft();
    setRenaming(null);
    if (value.trim()) await renameFile(props.path, value);
  };

  return (
    <input
      class={props.class}
      value={draft()}
      autofocus
      onClick={(event) => event.stopPropagation()}
      onInput={(event) => setDraft(event.currentTarget.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          void commit();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setRenaming(null);
        }
      }}
    />
  );
}
