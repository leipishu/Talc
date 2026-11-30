import { onCleanup, onMount } from "solid-js";
import { openFile, openFolder, saveFile } from "./document";
import { runFormat } from "../editor/format";
import { activeView, currentMode, enterRoute, patch, sessions } from "./modes";
import { MODES } from "./modes/registry";
import { setPaletteOpen, setTheme, theme } from "./store";

function togglePanel(): void {
  const id = currentMode();
  if (!id || MODES[id].tools.length === 0) return;
  patch(id, { panelOpen: !sessions[id].panelOpen });
}

function toggleAside(): void {
  const id = currentMode();
  if (!id || MODES[id].id !== "notes") return;
  patch(id, { asideOpen: !sessions[id].asideOpen });
}

function handleFile(key: string, shift: boolean): boolean {
  if (key === "s" && !shift) {
    void saveFile();
    return true;
  }
  if (key === "o" && !shift) {
    void openFile();
    return true;
  }
  if (key === "o" && shift) {
    void openFolder();
    return true;
  }
  return false;
}

function handleChrome(key: string, shift: boolean): boolean {
  if ((key === "k" && !shift) || (key === "p" && shift)) {
    setPaletteOpen(true);
    return true;
  }
  if (key === "h" && shift) {
    enterRoute("home");
    return true;
  }
  if (key === "l" && shift) {
    setTheme(theme() === "dark" ? "light" : "dark");
    return true;
  }
  return false;
}

/** 编辑器内的 Ctrl+B / Ctrl+I 属于排版动作，不该被侧栏快捷键抢走。 */
function handleInline(event: KeyboardEvent, key: string, shift: boolean): boolean {
  const target = event.target as HTMLElement | null;
  if (shift || !target?.closest(".cm-editor")) return false;
  const id = currentMode();
  if (!id || sessions[id].view !== "wysiwyg") return false;
  if (key !== "b" && key !== "i") return false;
  runFormat(activeView(), key === "b" ? "bold" : "italic");
  return true;
}

function handle(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  const shift = event.shiftKey;

  if (handleInline(event, key, shift)) {
    event.preventDefault();
    return;
  }

  if (handleFile(key, shift) || handleChrome(key, shift)) {
    event.preventDefault();
    return;
  }
  if (key === "b") {
    event.preventDefault();
    if (shift) toggleAside();
    else togglePanel();
  }
}

export function useGlobalKeys(): void {
  onMount(() => {
    window.addEventListener("keydown", handle);
    onCleanup(() => window.removeEventListener("keydown", handle));
  });
}
