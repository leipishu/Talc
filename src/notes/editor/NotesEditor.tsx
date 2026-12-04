import { notesBuild, useNotesChange, useNotesSession } from "./hooks";

/** 一个叶子里的编辑器。
 *
 *  生命周期在 `EditorSession`；笔记特有的东西（按叶子复用视图、按标签存状态、
 *  保存走 scheduleSave、附件落到当前库）在 `hooks.ts`。
 *
 *  `tabId` 必须以访问器形式往下传：同一个叶子切换标签时这个组件不会重建，
 *  读一次快照会让编辑器一直停在上一个标签上。 */
export function NotesEditor(props: { leafId: string; tabId: string }) {
  let host: HTMLDivElement | undefined;
  const tabId = () => props.tabId;

  const onChange = useNotesChange(tabId);
  const build = notesBuild(tabId, onChange);
  useNotesSession({
    host: () => host,
    leafId: props.leafId,
    tabId,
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
