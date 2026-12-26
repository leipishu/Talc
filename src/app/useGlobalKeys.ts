import { onCleanup, onMount } from "solid-js";
import { currentMode, route } from "./modes";
import { exitImmersive, immersive } from "./immersive";
import { settingsOpen, setSettingsOpen } from "./settings";
import { propsOpen, setPropsOpen, setSplitPropsOpen, splitPropsOpen } from "./store";
import { dispatchKey } from "./keybindings/dispatch";
import { isKeyRecording } from "./keybindings/recording";
import { handlersOf } from "./keybindings/registry";
import { notesSharedHandlers, sharedHandlers } from "./keybindings/sharedHandlers";

/** Esc 先关浮层，再退沉浸。弹窗自己已经处理过 Esc（defaultPrevented）时不重复。 */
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
    exitImmersive();
    return true;
  }
  return false;
}

/** 博客 / 简单 / 启动台共用一套处理器；笔记模式把自己的处理器表注册进
 *  `keybindings/registry`，这里按当前模式取表分发。Esc 浮层由笔记自己的捕获监听先处理。 */
export function useGlobalKeys(): void {
  onMount(() => {
    const handle = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || isKeyRecording()) return;
      if (route() === "notes") {
        // 只合并笔记真正需要的应用级共享命令，其余全部由笔记自己的处理器负责
        dispatchKey(event, "notes", { ...notesSharedHandlers, ...handlersOf("notes") });
        return;
      }
      if (handleEscape(event)) {
        event.preventDefault();
        return;
      }
      dispatchKey(event, currentMode() ?? "home", sharedHandlers);
    };
    window.addEventListener("keydown", handle);
    onCleanup(() => window.removeEventListener("keydown", handle));
  });
}
