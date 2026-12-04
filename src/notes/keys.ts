import { onCleanup, onMount } from "solid-js";
import { runFormat } from "../editor/format";
import { viewOf } from "./editor/cache";
import { createUntitled, saveTab } from "./io";
import { splitActive } from "./store/pane";
import { activeTab, closeActiveTab, cycleTab, toggleTabMode } from "./store/tabs";
import { setWorkspace, workspace } from "./store/workspace";

function inEditor(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return typeof element?.closest === "function" && element.closest(".cm-editor") !== null;
}

function inField(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (typeof element?.closest !== "function") return false;
  return element.closest("input, textarea, select, [contenteditable='true']") !== null;
}

/** 编辑器里的 Ctrl+B / Ctrl+I 是排版，不是侧栏。 */
function handleInline(event: KeyboardEvent, key: string): boolean {
  if (key !== "b" && key !== "i") return false;
  const view = viewOf(workspace.activeLeaf);
  if (!view) return false;
  event.preventDefault();
  runFormat(view, key === "b" ? "bold" : "italic");
  return true;
}

function handleNoteKey(key: string, shift: boolean): boolean {
  if (key === "n" && !shift) {
    void createUntitled();
    return true;
  }
  if (key === "w" && !shift) {
    closeActiveTab();
    return true;
  }
  if (key === "tab") {
    cycleTab(shift ? -1 : 1);
    return true;
  }
  return false;
}

function handleViewKey(key: string, shift: boolean): boolean {
  if (key === "\\") {
    splitActive(shift ? "bottom" : "right");
    return true;
  }
  if (key === "e" && !shift) {
    const tab = activeTab();
    if (tab) toggleTabMode(tab.id);
    return true;
  }
  if (key === "s" && !shift) {
    const tab = activeTab();
    if (tab) void saveTab(tab.id);
    return true;
  }
  if (key === "b" && shift) {
    setWorkspace("left", "open", !workspace.left.open);
    return true;
  }
  return false;
}

function handle(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey)) return;

  const key = event.key.toLowerCase();
  const shift = event.shiftKey;
  const editor = inEditor(event.target);

  if (editor && !shift && handleInline(event, key)) return;
  if (!editor && inField(event.target)) return;

  if (handleNoteKey(key, shift) || handleViewKey(key, shift)) event.preventDefault();
}

/** 捕获阶段注册：共享的全局快捷键在笔记模式下已经让路，
 *  这里仍然先手处理，避免将来别处新增监听时抢键。 */
export function useNotesKeys(): void {
  onMount(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      handle(event);
    };
    window.addEventListener("keydown", onKey, true);
    onCleanup(() => window.removeEventListener("keydown", onKey, true));
  });
}
