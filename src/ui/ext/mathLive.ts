import type { MathfieldElement } from "mathlive";

/** MathLive 按需加载：排版引擎加字体接近 1MB，只在公式弹窗切到
 *  所见即所得时才下载。字体走包内的 fonts.css，不访问 CDN——
 *  桌面应用离线也要能编辑。 */
let task: Promise<void> | null = null;

export function loadMathLive(): Promise<void> {
  task ??= Promise.all([import("mathlive"), import("mathlive/fonts.css")])
    .then(([module]) => {
      const { MathfieldElement: Element } = module;
      Element.fontsDirectory = null;
      Element.soundsDirectory = null;
    })
    .catch((error: unknown) => {
      // 失败不留在缓存里：下一次切回来还能再试一次
      task = null;
      throw error;
    });
  return task;
}

/** 给调用方一个明确的类型别名，避免每个组件都从包里 import 一次。 */
export type MathFieldElementRef = MathfieldElement;

/** 编辑中的空槽会以 `\placeholder{}` 出现在 value 里。写进 Markdown 之前要去掉：
 *  KaTeX 不认识它，留着会在预览里变成红字。 */
export function stripPlaceholders(latex: string): string {
  return latex.replace(/\\placeholder\{\}/g, "");
}
