import { notesBuild, useNotesChange, useNotesSession } from "./hooks";

/** 一个叶子里的编辑器。
 *
 *  生命周期在 `EditorSession`；笔记特有的东西（按叶子复用视图、按标签存状态、
 *  保存走 scheduleSave、附件落到当前库）在 `hooks.ts`。 */
export function NotesEditor(props: { leafId: string; tabId: string }) {
  let host: HTMLDivElement | undefined;

  const onChange = useNotesChange(props.tabId);
  const build = notesBuild(props.tabId, onChange);
  useNotesSession({
    host: () => host,
    leafId: props.leafId,
    tabId: props.tabId,
    build,
  });

  return (
    <div
      class="notes-editor"
      ref={(el) => {
        host = el;
      }}
    />
  );
}
