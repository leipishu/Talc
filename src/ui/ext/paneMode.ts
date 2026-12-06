export type PaneMode = "visual" | "source";

/** 每个编辑器记住自己上次用的模式。键按能力分开：
 *  公式与图表的使用习惯不一样，不该互相覆盖。 */
export function loadPaneMode(key: string): PaneMode {
  try {
    return window.localStorage.getItem(`talc.${key}.mode`) === "source" ? "source" : "visual";
  } catch {
    return "visual";
  }
}

export function savePaneMode(key: string, mode: PaneMode): void {
  try {
    window.localStorage.setItem(`talc.${key}.mode`, mode);
  } catch {
    // 配额不足就只在本次会话里记住
  }
}
