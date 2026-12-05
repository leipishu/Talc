import { createSignal } from "solid-js";

/** "新建笔记"弹窗的开关。`dir` 是右键菜单指定的落点（绝对路径），
 *  null 表示按配置里的默认位置。 */

export interface NewNoteRequest {
  dir: string | null;
}

export const [newNoteRequest, setNewNoteRequest] = createSignal<NewNoteRequest | null>(null);

export function openNewNote(dir: string | null = null): void {
  setNewNoteRequest({ dir });
}

export function closeNewNote(): void {
  setNewNoteRequest(null);
}
