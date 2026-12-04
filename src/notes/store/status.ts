import { createSignal } from "solid-js";

export interface CursorInfo {
  line: number;
  column: number;
}

/** 光标位置与保存状态都是"显示用"的瞬时值：不进会话、不落盘。
 *  单独放一处，避免状态栏为了读它们而订阅整份工作区。 */
export const [cursor, setCursor] = createSignal<CursorInfo | null>(null);
export const [saving, setSaving] = createSignal(false);
export const [noteCount, setNoteCount] = createSignal(0);

/** 全库笔记名（不含扩展名），`[[` 补全用。由文件树在重读时顺手写入——
 *  补全只需要名字，为它单独再扫一遍目录不值当。 */
export const [noteNames, setNoteNames] = createSignal<string[]>([]);

/** 磁盘变动计数：新建、保存、外部改动之后递增，文件树与状态栏挂在上面刷新。
 *  不把树本身放进全局状态：树是异步资源，放进来只会让每次按键都重新派生。 */
export const [fsRev, setFsRev] = createSignal(0);

export function bumpFs(): void {
  setFsRev((value) => value + 1);
}
