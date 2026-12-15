import { createSignal } from "solid-js";

export interface MenuItem {
  label: string;
  danger?: boolean;
  /** 选区已经带着这个格式：菜单项染强调色，点下去是剥离 */
  on?: boolean;
  run: () => void;
}

export interface CustomMenu {
  x: number;
  y: number;
  title?: string;
  items: MenuItem[];
}

/** 局部右键菜单：编辑器里的扩展块、公式字段这类"知道自己该提供什么动作"
 *  的地方把自己的菜单塞进来，由全局的 ContextMenu 统一渲染成应用样式。 */
const [customMenu, setCustomMenu] = createSignal<CustomMenu | null>(null);

export { customMenu };

export function openCustomMenu(menu: CustomMenu): void {
  setCustomMenu(menu);
}

export function closeCustomMenu(): void {
  setCustomMenu(null);
}
