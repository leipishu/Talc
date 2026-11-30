import { createSignal } from "solid-js";
import type { EditorView } from "@codemirror/view";
import { SAMPLE_DOC } from "../doc/sample";

export type ViewMode = "source" | "live" | "split";
export type ThemeName = "light" | "dark";

const params = new URLSearchParams(window.location.search);
const initialMode = params.get("mode");
const initialTheme = params.get("theme");

const [mode, setMode] = createSignal<ViewMode>(
  initialMode === "source" || initialMode === "split" || initialMode === "live"
    ? initialMode
    : "live",
);
const [theme, setTheme] = createSignal<ThemeName>(initialTheme === "light" ? "light" : "dark");
const [text, setText] = createSignal(SAMPLE_DOC);
const [docPath, setDocPath] = createSignal<string | null>(null);
const [dirty, setDirty] = createSignal(false);
const [loadToken, setLoadToken] = createSignal(0);
const [paletteOpen, setPaletteOpen] = createSignal(false);
const [toastText, setToastText] = createSignal("");
const [vaultRoot, setVaultRoot] = createSignal<string | null>(params.get("vault")?.trim() || null);
const [sidebarView, setSidebarView] = createSignal<"files" | "git" | "links">("files");
/** Theme CSS gathered from the open repository; empty means "use built-in styling". */
const [themeCss, setThemeCss] = createSignal("");
const [vimMode, setVimModeSignal] = createSignal(window.localStorage.getItem("talc.vim") === "1");
/** Product mode: a vault of notes, a blog repository, or a single loose file. */
const [workMode, setWorkMode] = createSignal<"notes" | "blog" | "simple">(
  params.get("work") === "notes" || params.get("work") === "simple"
    ? (params.get("work") as "notes" | "simple")
    : "blog",
);

export {
  mode,
  setMode,
  theme,
  setTheme,
  text,
  setText,
  docPath,
  dirty,
  setDirty,
  loadToken,
  paletteOpen,
  setPaletteOpen,
  toastText,
  vaultRoot,
  setVaultRoot,
  sidebarView,
  setSidebarView,
  themeCss,
  setThemeCss,
  vimMode,
  workMode,
  setWorkMode,
};

let view: EditorView | null = null;

export function registerView(next: EditorView | null): void {
  view = next;
}

export function focusEditor(): void {
  view?.focus();
}

/** Replace the document with the smallest possible splice so the cursor and
 *  scroll position survive property-panel edits. */
export function replaceDoc(next: string): void {
  const target = view;
  if (!target) return;
  const current = target.state.doc.toString();
  if (current === next) return;

  const limit = Math.min(current.length, next.length);
  let head = 0;
  while (head < limit && current[head] === next[head]) head++;

  let tail = 0;
  while (
    tail < limit - head &&
    current[current.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail++;
  }

  target.dispatch({
    changes: {
      from: head,
      to: current.length - tail,
      insert: next.slice(head, next.length - tail),
    },
  });
}

/** Swap the whole buffer, e.g. after opening a file. */
export function loadDocument(path: string | null, content: string): void {
  setDocPath(path);
  setText(content);
  setLoadToken((token) => token + 1);
  setDirty(false);
}

export function fileName(): string {
  const path = docPath();
  if (!path) return "未命名.md";
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

let toastTimer: number | undefined;

export function setVimMode(next: boolean): void {
  setVimModeSignal(next);
  window.localStorage.setItem("talc.vim", next ? "1" : "0");
}

export function showToast(message: string): void {
  setToastText(message);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => setToastText(""), 1900);
}
