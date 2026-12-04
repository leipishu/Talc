import { createSignal } from "solid-js";
import type { Target } from "./actions";
import { useDismiss } from "./useLive";

export interface MenuState {
  x: number;
  y: number;
  target: Target | null;
}

/** 右键菜单的开关与命中判定。点空白处、失焦、Esc 都关掉。 */
export function useTreeMenu(collapseTo: (path: string) => void) {
  const [menu, setMenu] = createSignal<MenuState | null>(null);

  const onContext = (event: MouseEvent): void => {
    event.preventDefault();
    const row = (event.target as HTMLElement | null)?.closest<HTMLElement>(".nrow");
    const path = row?.dataset.path;
    if (path) collapseTo(path);
    const target: Target | null = path
      ? { path, kind: row?.dataset.kind === "dir" ? "dir" : "file" }
      : null;
    setMenu({ x: event.clientX, y: event.clientY, target });
  };

  useDismiss(() => setMenu(null));

  return { menu, setMenu, onContext };
}
