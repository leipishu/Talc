export type MathMode = "visual" | "source";

const KEY = "talc.math.mode";

/** 上次用的编辑方式。默认所见即所得：这是新用户更需要的那个入口，
 *  源码模式留给要精确控制 LaTeX 的人。 */
export function loadMathMode(): MathMode {
  try {
    return window.localStorage.getItem(KEY) === "source" ? "source" : "visual";
  } catch {
    return "visual";
  }
}

export function saveMathMode(mode: MathMode): void {
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    // 配额不足就只在本次会话里记住
  }
}
