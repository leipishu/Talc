import { createSignal } from "solid-js";

/** 命令面板/快速切换的开合状态。
 *
 *  单独成模块是为了让命令表（`commands.ts`）也能打开面板而不与组件互相 import。
 *  `notes` 模式是快速切换，`commands` 模式是命令面板；输入 `>` 可以在面板里切换。 */

export type PaletteMode = "notes" | "commands";

export const [paletteMode, setPaletteMode] = createSignal<PaletteMode | null>(null);

export function openPalette(mode: PaletteMode): void {
  setPaletteMode(mode);
}

export function closePalette(): void {
  setPaletteMode(null);
}
