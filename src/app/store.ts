import { createSignal } from "solid-js";

export type ThemeName = "light" | "dark";

const params = new URLSearchParams(window.location.search);

export const [theme, setTheme] = createSignal<ThemeName>(
  params.get("theme") === "light" ? "light" : "dark",
);
export const [paletteOpen, setPaletteOpen] = createSignal(false);
export const [toastText, setToastText] = createSignal("");
export const [vimMode, setVimModeSignal] = createSignal(
  window.localStorage.getItem("talc.vim") === "1",
);

/** 提交或推送之后递增，让状态栏与文章库的变更标记一起刷新。 */
export const [gitRev, setGitRev] = createSignal(0);

export function refreshGit(): void {
  setGitRev((value) => value + 1);
}

export function setVimMode(next: boolean): void {
  setVimModeSignal(next);
  window.localStorage.setItem("talc.vim", next ? "1" : "0");
}

let toastTimer: number | undefined;

export function showToast(message: string): void {
  setToastText(message);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => setToastText(""), 1900);
}
