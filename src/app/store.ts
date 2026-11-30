import { createSignal } from "solid-js";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { SAMPLE_DOC } from "../doc/sample";

export type ViewMode = "source" | "live" | "split";
export type ThemeName = "light" | "dark";
export type Route = "home" | "blog" | "notes" | "simple";
export type SidebarView = "files" | "search" | "outline" | "links";

const params = new URLSearchParams(window.location.search);
const initialMode = params.get("mode");
const initialTheme = params.get("theme");
const initialRoute = params.get("route");

const [mode, setMode] = createSignal<ViewMode>(
  initialMode === "source" || initialMode === "split" || initialMode === "live"
    ? initialMode
    : "live",
);
const [theme, setTheme] = createSignal<ThemeName>(initialTheme === "light" ? "light" : "dark");
const startRoute: Route =
  initialRoute === "blog" || initialRoute === "notes" || initialRoute === "simple"
    ? initialRoute
    : "home";
const [route, setRoute] = createSignal<Route>(startRoute);

const [text, setText] = createSignal(startRoute === "home" ? "" : seed(startRoute));
const [docPath, setDocPath] = createSignal<string | null>(null);
const [dirty, setDirty] = createSignal(false);
const [applyToken, setApplyToken] = createSignal(0);
const [pendingState, setPendingState] = createSignal<EditorState | null>(null);
const [paletteOpen, setPaletteOpen] = createSignal(false);
const [toastText, setToastText] = createSignal("");
const [vaultRoot, setVaultRoot] = createSignal<string | null>(params.get("vault")?.trim() || null);
const [sidebarView, setSidebarView] = createSignal<SidebarView>("files");
const [themeCss, setThemeCss] = createSignal("");
const [vimMode, setVimModeSignal] = createSignal(window.localStorage.getItem("talc.vim") === "1");

export {
  mode,
  setMode,
  theme,
  setTheme,
  route,
  text,
  setText,
  docPath,
  dirty,
  setDirty,
  applyToken,
  pendingState,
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
};

interface Session {
  state: EditorState | null;
  docPath: string | null;
  text: string;
  view: ViewMode;
  panel: SidebarView;
  dirty: boolean;
}

const sessions = new Map<Route, Session>();

let view: EditorView | null = null;

export function registerView(next: EditorView | null): void {
  view = next;
}

export function focusEditor(): void {
  view?.focus();
}

/** Content used the first time a mode is entered, so the workspace is never blank. */
function seed(next: Route): string {
  if (next === "blog") return SAMPLE_DOC;
  if (next === "notes") return "# 用 CodeMirror 还是自己写\n\n结论先放这里：用 CodeMirror 6。\n";
  if (next === "simple") return "随手记一点东西。\n";
  return "";
}

function saveSession(current: Route): void {
  if (current === "home") return;
  sessions.set(current, {
    state: view?.state ?? null,
    docPath: docPath(),
    text: text(),
    view: mode(),
    panel: sidebarView(),
    dirty: dirty(),
  });
}

/** Switch modes, keeping each mode's document, cursor and undo history intact. */
export function enterRoute(next: Route): void {
  if (route() === next) return;
  saveSession(route());
  setRoute(next);

  if (next === "home") {
    setPendingState(null);
    return;
  }

  const saved = sessions.get(next);
  if (saved) {
    setDocPath(saved.docPath);
    setText(saved.text);
    setDirty(saved.dirty);
    setMode(saved.view);
    setSidebarView(saved.panel);
    setPendingState(saved.state);
  } else {
    setDocPath(null);
    setText(seed(next));
    setDirty(false);
    setSidebarView("files");
    setPendingState(null);
  }
  setApplyToken((token) => token + 1);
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
  setDirty(false);
  setPendingState(null);
  setApplyToken((token) => token + 1);
}

export function fileName(): string {
  const path = docPath();
  if (!path) return "未命名.md";
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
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
