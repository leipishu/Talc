import { createSignal } from "solid-js";
import { isDesktop } from "../ipc/desktop";
import type { ModeId } from "./modes/types";
import { bridge as notesBridge } from "./immersiveBridge";

/** 沉浸写作：只留正文，按设置决定保留哪些界面。
 *
 *  桌面壳里进入时切到原生全屏（隐藏任务栏，不经过 WebView 的全屏提示）；
 *  退出时恢复进入前的状态。浏览器预览里只切换布局，不调用 Fullscreen API——
 *  那个会弹出浏览器自己的提示条，与应用样式格格不入。 */
const [immersive, setImmersiveSignal] = createSignal(false);
export { immersive };

/** 进入瞬间的应用风格提示（替代 WebView 自带的全屏提示），几秒后淡出。 */
const [immersiveNotice, setImmersiveNotice] = createSignal(false);
export { immersiveNotice };

let noticeTimer: number | undefined;
let enteredFullscreen = false;

/** 进入沉浸写作（或沉浸中切换模式）时把侧栏面板收起，只留图标条；退出时恢复原状态。
 *  用动态导入避免和 modes / notes store 形成初始化环。 */
const savedPanels = new Map<ModeId, boolean>();

export function collapseImmersiveSidebar(mode: ModeId): void {
  if (mode === "simple") return;
  if (mode === "notes") {
    const api = notesBridge();
    if (!api) return;
    const wasOpen = api.collapseSidebar();
    if (!savedPanels.has("notes")) savedPanels.set("notes", wasOpen);
    return;
  }
  void import("./modes").then((module) => {
    if (!immersive()) return;
    if (!savedPanels.has("blog")) savedPanels.set("blog", module.sessions.blog.panelOpen);
    if (module.sessions.blog.panelOpen) module.patch("blog", { panelOpen: false });
  });
}

function restoreSidebars(): void {
  const saved = [...savedPanels.entries()];
  savedPanels.clear();
  for (const [mode, open] of saved) {
    if (mode === "notes") {
      notesBridge()?.restoreSidebar(open);
    } else if (mode === "blog") {
      void import("./modes").then((module) => {
        if (immersive()) return;
        if (module.sessions.blog.panelOpen !== open) module.patch("blog", { panelOpen: open });
      });
    }
  }
}

function showNotice(): void {
  window.clearTimeout(noticeTimer);
  setImmersiveNotice(true);
  noticeTimer = window.setTimeout(() => setImmersiveNotice(false), 2800);
}

function hideNotice(): void {
  window.clearTimeout(noticeTimer);
  setImmersiveNotice(false);
}

async function setNativeFullscreen(next: boolean): Promise<void> {
  if (!isDesktop) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    if (next) {
      if (await win.isFullscreen()) {
        enteredFullscreen = false;
        return;
      }
      await win.setFullscreen(true);
      // 进入请求返回前用户可能已经退出：以当前状态为准，不把全屏留在后台
      enteredFullscreen = immersive();
      if (!enteredFullscreen) await win.setFullscreen(false);
    } else if (enteredFullscreen) {
      enteredFullscreen = false;
      await win.setFullscreen(false);
    }
  } catch {
    // 窗口 API 不可用时退回纯布局沉浸，不阻断写作
  }
}

function focusEditor(): void {
  window.requestAnimationFrame(() => {
    const host = document.querySelector<HTMLElement>(".cm-content");
    host?.focus();
  });
}

export function enterImmersive(): void {
  if (immersive()) return;
  setImmersiveSignal(true);
  showNotice();
  focusEditor();
  // 动态取设置模块：沉浸信号被笔记快捷键引用，不能让这条链把整份设置拖进笔记首屏
  void import("./settings").then((module) => {
    module.setSettingsOpen(false);
    if (immersive() && module.settings().immersive.fullscreen) void setNativeFullscreen(true);
  });
}

export function exitImmersive(): void {
  if (!immersive()) return;
  setImmersiveSignal(false);
  hideNotice();
  restoreSidebars();
  if (enteredFullscreen) void setNativeFullscreen(false);
}

export function toggleImmersive(): void {
  if (immersive()) exitImmersive();
  else enterImmersive();
}
