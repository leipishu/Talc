import { onCleanup, onMount } from "solid-js";
import { openFile, openFolder, saveFile } from "./document";
import { runFormat } from "../editor/format";
import {
  activeView,
  closeActiveTab,
  currentMode,
  cycleTab,
  enterRoute,
  patch,
  sessions,
} from "./modes";
import { MODES } from "./modes/registry";
import { immersive, setSettingsOpen, settingsOpen, toggleImmersive } from "./settings";
import {
  propsOpen,
  setPaletteOpen,
  setPropsOpen,
  setSplitPropsOpen,
  setTheme,
  showToast,
  splitPropsOpen,
  theme,
} from "./store";
import { t } from "../i18n";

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
  if (key === "f" && shift) {
    toggleImmersive();
    return true;
  }
  if (key === "," && !shift) {
    setSettingsOpen(true);
    return true;
  }
  return false;
}

/** Esc 先关浮层，再退沉浸。 */
function handleEscape(event: KeyboardEvent): boolean {
  if (event.key !== "Escape") return false;
  if (propsOpen() || splitPropsOpen()) {
    setPropsOpen(false);
    setSplitPropsOpen(false);
    return true;
  }
  if (settingsOpen()) {
    setSettingsOpen(false);
    return true;
  }
  if (immersive()) {
    toggleImmersive();
    return true;
  }
  return false;
}

/** 编辑器内的 Ctrl+B / Ctrl+I 属于排版动作，不该被侧栏快捷键抢走。 */
function handleInline(event: KeyboardEvent, key: string, shift: boolean): boolean {
  // 事件目标是 window 时没有 closest，别让一次合成事件把整条快捷键链打断
  const target = event.target as HTMLElement | null;
  if (shift || typeof target?.closest !== "function" || !target.closest(".cm-editor")) return false;
  const id = currentMode();
  if (!id || sessions[id].view !== "wysiwyg") return false;
  if (key !== "b" && key !== "i") return false;
  runFormat(activeView(), key === "b" ? "bold" : "italic");
  return true;
}

function handleTab(key: string, shift: boolean): boolean {
  if (key === "tab") {
    cycleTab(shift ? -1 : 1);
    return true;
  }
  if (key === "w" && !shift) {
    if (closeActiveTab() === "dirty") showToast(t("tab.closeDirty"));
    return true;
  }
  return false;
}

function handle(event: KeyboardEvent): void {
  if (handleEscape(event)) {
    event.preventDefault();
    return;
  }
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  const shift = event.shiftKey;

  if (handleInline(event, key, shift)) {
    event.preventDefault();
    return;
  }

  if (handleTab(key, shift)) {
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
