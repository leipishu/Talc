import { isImeKey } from "../../app/ime";

export type PaletteAction = "escape" | "down" | "up" | "run" | null;

export interface PaletteKeyDecision {
  action: PaletteAction;
  /** Shift + Ctrl/Cmd + Enter：分屏打开。 */
  split?: boolean;
}

/** 面板键盘动作判定：组合态直接返回 null，不 preventDefault、不移动选中项、不执行命令。 */
export function paletteKey(event: {
  key: string;
  isComposing?: boolean;
  keyCode?: number;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): PaletteKeyDecision {
  if (isImeKey({ isComposing: Boolean(event.isComposing), keyCode: event.keyCode ?? 0 })) {
    return { action: null };
  }
  if (event.key === "Escape") return { action: "escape" };
  if (event.key === "ArrowDown") return { action: "down" };
  if (event.key === "ArrowUp") return { action: "up" };
  if (event.key === "Enter") {
    return {
      action: "run",
      split: Boolean(event.shiftKey && (event.ctrlKey || event.metaKey)),
    };
  }
  return { action: null };
}
