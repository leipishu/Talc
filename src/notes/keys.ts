import { onCleanup, onMount } from "solid-js";
import { showAside } from "./aside/Aside";
import { capabilities } from "../app/capabilities";
import { viewOf } from "./editor/cache";
import { openDaily } from "./daily/daily";
import { openNewNote } from "./templates/store";
import { closeGraph, graphOpen } from "./graph/store";
import { saveTab } from "./io";
import { navigate, openPath } from "./links/open";
import { openPalette } from "./palette/store";
import { closeHelp, helpOpen, openHelp } from "./help/store";
import { closeLeaf, splitActive } from "./store/pane";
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

/** 编辑器里的 Ctrl+B / Ctrl+I 是排版，不是侧栏。
 *
 *  排版要读语法树，`editor/format` 因此静态依赖 CodeMirror。这里按需取：
 *  静态导入会把整个编辑器塞进笔记首屏的依赖闭包（约 96KB gzip）。按键发生时
 *  编辑器必然已经挂载、那个块早已下载，动态导入只是取缓存，不会多一次往返。 */
function handleInline(event: KeyboardEvent, key: string): boolean {
  if (key !== "b" && key !== "i") return false;
  const view = viewOf(workspace.activeLeaf);
  if (!view) return false;
  event.preventDefault();
  void import("../editor/format").then((module) =>
    module.runFormat(view, key === "b" ? "bold" : "italic"),
  );
  return true;
}

/** 分屏打开当前这一篇。只建一个空窗格的话，用户还得再选一次文件。 */
function handleSplit(shift: boolean): void {
  const tab = activeTab();
  const side = shift ? "bottom" : "right";
  if (tab?.path) void openPath(tab.path, 1, { split: true, side });
  else splitActive(side);
}

/** 导航类快捷键：无论焦点在哪都生效。输入框里按 Ctrl+O 也想快速切换。 */
function handleGlobal(key: string, shift: boolean, alt: boolean): boolean {
  if (key === "o" && !shift) {
    openPalette("notes");
    return true;
  }
  if (key === "p" && !shift) {
    openPalette("commands");
    return true;
  }
  if (key === "f" && shift) {
    setWorkspace("left", "view", "search");
    setWorkspace("left", "open", true);
    return true;
  }
  if (alt && key === "arrowleft") {
    void navigate("back");
    return true;
  }
  if (alt && key === "arrowright") {
    void navigate("forward");
    return true;
  }
  if (key === "\\") {
    handleSplit(shift);
    return true;
  }
  if (alt && key === "d" && capabilities().daily) {
    void openDaily(0);
    return true;
  }
  return false;
}

function handleNoteKey(key: string, shift: boolean): boolean {
  if (key === "n" && !shift) {
    openNewNote();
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
  if (key === "w" && shift) {
    // 关掉整个窗格（含里面的标签）：分屏之后总得有办法收回去
    closeLeaf(workspace.activeLeaf);
    return true;
  }
  if (key === "b" && shift) {
    setWorkspace("left", "open", !workspace.left.open);
    return true;
  }
  if (key === "l" && shift) {
    showAside("backlinks");
    return true;
  }
  return false;
}

/** F1 与 Esc 属于“浮层”：先于所有模式快捷键处理。 */
function handleOverlay(event: KeyboardEvent): boolean {
  if (event.key === "F1") {
    event.preventDefault();
    openHelp();
    return true;
  }
  if (event.key === "Escape" && (helpOpen() || graphOpen())) {
    event.preventDefault();
    if (helpOpen()) closeHelp();
    else closeGraph();
    return true;
  }
  return false;
}

function handle(event: KeyboardEvent): void {
  if (handleOverlay(event)) return;
  if (!(event.ctrlKey || event.metaKey)) return;

  const key = event.key.toLowerCase();
  const shift = event.shiftKey;
  const alt = event.altKey;
  const editor = inEditor(event.target);

  if (handleGlobal(key, shift, alt)) {
    event.preventDefault();
    return;
  }

  if (editor && !shift && handleInline(event, key)) return;
  if (!editor && inField(event.target)) return;

  if (handleNoteKey(key, shift) || handleViewKey(key, shift)) event.preventDefault();
}

/** 鼠标侧键：后退/前进。笔记本上没有侧键，桌面鼠标上很自然。 */
function handleMouse(event: MouseEvent): void {
  if (event.button === 3) {
    event.preventDefault();
    void navigate("back");
  } else if (event.button === 4) {
    event.preventDefault();
    void navigate("forward");
  }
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
    window.addEventListener("mousedown", handleMouse, true);
    onCleanup(() => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", handleMouse, true);
    });
  });
}
