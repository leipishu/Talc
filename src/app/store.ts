import { createSignal } from "solid-js";

export type ThemeName = "light" | "dark" | "sepia";

const params = new URLSearchParams(window.location.search);

const asked = params.get("theme");
export const [theme, setTheme] = createSignal<ThemeName>(
  asked === "light" || asked === "sepia" ? asked : "dark",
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

const THEME_ORDER: ThemeName[] = ["dark", "light", "sepia"];

export function cycleTheme(): void {
  const index = THEME_ORDER.indexOf(theme());
  setTheme(THEME_ORDER[(index + 1) % THEME_ORDER.length]);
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
