import { createSignal } from "solid-js";
import { cycleTheme, setTheme, theme } from "./settings";
import type { ThemeName } from "./settings";

export { cycleTheme, setTheme, theme };
export type { ThemeName };

export const [toastText, setToastText] = createSignal("");
/** 提示条上的可选动作（如「撤销」）；没有动作时为 null。 */
export const [toastAction, setToastAction] = createSignal<{
  label: string;
  run: () => void;
} | null>(null);
/** 正文顶部属性条的展开态：标题栏的文件名按钮、快捷键、Esc 都操作它。 */
export const [propsOpen, setPropsOpen] = createSignal(false);
/** 副栏的属性条单独开合：两栏是两套编辑器，展开状态不该互相牵连 */
export const [splitPropsOpen, setSplitPropsOpen] = createSignal(false);

/** 提交或推送之后递增，让状态栏与文章库的变更标记一起刷新。 */
export const [gitRev, setGitRev] = createSignal(0);

export function refreshGit(): void {
  setGitRev((value) => value + 1);
}

/** 磁盘上的文件变了（新建 / 改名 / 删除 / 保存）就递增。
 *  目录树、文章库、搜索结果都挂在这个计数上，谁也不用去通知谁。 */
export const [fsRev, setFsRev] = createSignal(0);

export function bumpFs(): void {
  setFsRev((value) => value + 1);
}

/** 启动台交给笔记外壳的一次性意图：打开某篇笔记，或直接进入全局图谱。 */
export type NotesIntent = { kind: "note"; path: string } | { kind: "graph" };

const [notesIntent, setNotesIntent] = createSignal<NotesIntent | null>(null);

export function requestNotesIntent(intent: NotesIntent): void {
  setNotesIntent(intent);
}

export function consumeNotesIntent(): NotesIntent | null {
  const current = notesIntent();
  if (current) setNotesIntent(null);
  return current;
}

let toastTimer: number | undefined;

function armToast(ms: number): void {
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    setToastText("");
    setToastAction(null);
  }, ms);
}

export function showToast(message: string): void {
  setToastText(message);
  setToastAction(null);
  armToast(1900);
}

/** 带动作的提示：留更久，让用户来得及点「撤销」。 */
export function showActionToast(message: string, label: string, run: () => void): void {
  setToastText(message);
  setToastAction({ label, run });
  armToast(6000);
}
