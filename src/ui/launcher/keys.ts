import { onCleanup, onMount } from "solid-js";
import { workspaceKey } from "../../app/workspaces";
import type { LauncherActions } from "./actions";
import type { LauncherState } from "./state";
import { isImeKey } from "../../app/ime";

/** 输入框里：/ 聚焦、Esc 清空、Enter 打开当前页第一条。返回 true 表示已经消费。 */
function handleTyping(
  event: KeyboardEvent,
  typing: boolean,
  state: LauncherState,
  actions: LauncherActions,
  search: () => HTMLInputElement | undefined,
): boolean {
  if (!typing) {
    if (event.key !== "/") return false;
    event.preventDefault();
    search()?.focus();
    return true;
  }
  // 输入框处于组合态：不处理也不落到列表导航
  if (isImeKey(event)) return true;
  if (event.key === "Escape") {
    state.setQuery("");
    state.setSelected(null);
    search()?.blur();
    return true;
  }
  if (event.key === "Enter") {
    const first = state.currentOrder()[0];
    if (first) actions.open(first);
    return true;
  }
  return true;
}

/** 列表里：↑↓ 换选中，Enter 打开。 */
function handleNavigation(
  event: KeyboardEvent,
  state: LauncherState,
  actions: LauncherActions,
): void {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    actions.move(event.key === "ArrowDown" ? 1 : -1);
    return;
  }
  if (event.key !== "Enter" || !state.selected()) return;
  const entry = state.currentOrder().find((item) => workspaceKey(item) === state.selected());
  if (entry) actions.open(entry);
}

/** 键盘只在启动台挂载期间生效，输入框里不抢方向键。 */
export function useLauncherKeys(
  state: LauncherState,
  actions: LauncherActions,
  search: () => HTMLInputElement | undefined,
): void {
  onMount(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement;
      if (handleTyping(event, typing, state, actions, search)) return;
      handleNavigation(event, state, actions);
    };
    window.addEventListener("keydown", onKey);
    onCleanup(() => window.removeEventListener("keydown", onKey));
  });
}
