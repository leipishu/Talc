import { createSignal } from "solid-js";
import { renameFile } from "../app/document";
import { setRenaming } from "../app/fileOps";

/** 原地改名：回车提交，Esc 放弃，失焦也算提交。
 *  文件树和文章库共用一套，行为才不会两样。 */
export function RenameInput(props: { path: string; initial: string; class?: string }) {
  const [draft, setDraft] = createSignal(props.initial);

  const commit = async () => {
    const value = draft();
    setRenaming(null);
    if (value.trim()) await renameFile(props.path, value);
  };

  return (
    <input
      class={props.class ?? "node__rename"}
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
