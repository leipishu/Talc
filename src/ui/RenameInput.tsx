import { createSignal } from "solid-js";
import { renameFile } from "../app/document";
import { setRenaming } from "../app/fileOps";
import { isImeKey } from "../app/ime";

/** 原地改名：回车提交，Esc 放弃，失焦也算提交。
 *  文章库与文件树的外壳各传自己的样式类，行为只有这一套。 */
export function RenameInput(props: { path: string; initial: string; class: string }) {
  const [draft, setDraft] = createSignal(props.initial);
  // 回车提交后紧接失焦、或卸载瞬间的 blur：只允许提交或取消发生一次
  let settled = false;

  const commit = async () => {
    if (settled) return;
    settled = true;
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
        if (isImeKey(event)) return;
        if (event.key === "Enter") {
          event.preventDefault();
          void commit();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          settled = true;
          setRenaming(null);
        }
      }}
    />
  );
}
