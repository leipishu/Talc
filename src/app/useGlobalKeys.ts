import { onCleanup, onMount } from "solid-js";
import { openFolder, saveFile } from "./document";
import { openFile } from "./openFiles";
import { runFormat } from "../editor/format";
import {
  activeView,
  closeActiveTab,
  currentMode,
  cycleTab,
  enterRoute,
  focusPane,
  paneView,
  patch,
  route,
  sessions,
} from "./modes";
import { MODES } from "./modes/registry";
import { openExportForActive } from "./export/state";
import { focusSearchPanel } from "./searchFocus";
import { immersive, setSettingsOpen, settingsOpen, toggleImmersive } from "./settings";
import {
  propsOpen,
  setPropsOpen,
  setSplitPropsOpen,
  setTheme,
  showToast,
  splitPropsOpen,
  theme,
} from "./store";
import { splitPane } from "./modes/layout";
import { newLeafId } from "./modes/migrate";
import { t } from "../i18n";
import { openNotesExport } from "../notes/export";

function togglePanel(): void {
  const id = currentMode();
  if (!id || MODES[id].tools.length === 0) return;
  patch(id, { panelOpen: !sessions[id].panelOpen });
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
    // 简单模式的单位是文件：它没有"换文件夹"这个动作，按键落空
    if (currentMode() === "simple") return false;
    void openFolder();
    return true;
  }
  return false;
}

/** Ctrl+K / Ctrl+Shift+P：把焦点送到侧栏的搜索面板。
 *  没有搜索工具的模式（简单模式）不处理——按键落空，好过弹一个空框。 */
function openSearch(): boolean {
  const id = currentMode();
  if (!id || !MODES[id].tools.some((tool) => tool.id === "search")) return false;
  patch(id, { tool: "search", panelOpen: true });
  focusSearchPanel();
  return true;
}

/** Ctrl+Shift+E：导出当前文件。三个模式都认（笔记另有自己的分发）。 */
function handleExport(key: string, shift: boolean): boolean {
  if (key !== "e" || !shift) return false;
  openExportForActive();
  return true;
}

function handleChrome(key: string, shift: boolean): boolean {
  if ((key === "k" && !shift) || (key === "p" && shift)) return openSearch();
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
  if (handleExport(key, shift)) return true;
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
  if (!id || paneView(id, focusPane(id)) !== "wysiwyg") return false;
  if (key !== "b" && key !== "i") return false;
  runFormat(activeView(), key === "b" ? "bold" : "italic");
  return true;
}

/** Ctrl+\\ 向右分屏，Ctrl+Shift+\\ 向下分屏。与标签条菜单、拖拽共用 splitPane。 */
function handleSplit(key: string, shift: boolean): boolean {
  if (key !== "\\") return false;
  const id = currentMode();
  if (!id) return false;
  splitPane(id, focusPane(id), shift ? "bottom" : "right", newLeafId());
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

/** 笔记模式自带一套快捷键（见 `src/notes/keys.ts`）。
 *  这里只保留跨模式的全局项：设置与回启动台。Esc 只负责关设置。 */
function handleNotesGlobal(event: KeyboardEvent): void {
  if (event.key === "Escape" && settingsOpen()) {
    setSettingsOpen(false);
    return;
  }
  if (!(event.ctrlKey || event.metaKey)) return;

  const key = event.key.toLowerCase();
  if (key === "," && !event.shiftKey) {
    event.preventDefault();
    setSettingsOpen(true);
  } else if (key === "e" && event.shiftKey) {
    event.preventDefault();
    openNotesExport();
  } else if (key === "h" && event.shiftKey) {
    event.preventDefault();
    enterRoute("home");
  }
}

function handle(event: KeyboardEvent): void {
  if (route() === "notes") {
    handleNotesGlobal(event);
    return;
  }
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

  if (handleTab(key, shift) || handleSplit(key, shift)) {
    event.preventDefault();
    return;
  }

  if (handleFile(key, shift) || handleChrome(key, shift)) {
    event.preventDefault();
    return;
  }
  if (key === "b" && !shift) {
    event.preventDefault();
    togglePanel();
  }
}

export function useGlobalKeys(): void {
  onMount(() => {
    window.addEventListener("keydown", handle);
    onCleanup(() => window.removeEventListener("keydown", handle));
  });
}
