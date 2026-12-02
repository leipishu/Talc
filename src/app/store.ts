import { createSignal } from "solid-js";

export type ThemeName = "light" | "dark" | "sepia";

const params = new URLSearchParams(window.location.search);

const asked = params.get("theme");
export const [theme, setTheme] = createSignal<ThemeName>(
  asked === "light" || asked === "sepia" ? asked : "dark",
);
export const [paletteOpen, setPaletteOpen] = createSignal(false);
export const [toastText, setToastText] = createSignal("");
/** 正文顶部属性条的展开态：标题栏的文件名按钮、命令面板、Esc 都操作它。 */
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

const THEME_ORDER: ThemeName[] = ["dark", "light", "sepia"];

export function cycleTheme(): void {
  const index = THEME_ORDER.indexOf(theme());
  setTheme(THEME_ORDER[(index + 1) % THEME_ORDER.length]);
}

let toastTimer: number | undefined;

export function showToast(message: string): void {
  setToastText(message);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => setToastText(""), 1900);
}
