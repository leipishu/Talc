import { createSignal } from "solid-js";
import type { Target } from "./actions";

export interface MenuState {
  x: number;
  y: number;
  target: Target | null;
}

/** 右键菜单的开关与命中判定。收起交给 `TreeMenu` 自己（点空白处、失焦、Esc），
 *  这里只负责"这一次点在哪一行"。 */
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

  return { menu, setMenu, onContext };
}
