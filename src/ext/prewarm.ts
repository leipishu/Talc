import type { PreparedBlock } from "../ipc";

/** 扩展块预取：Rust 在打开时给出清单，这里在空闲时段把 JS 渲染器模块加载好、
 *  结果填进它们各自的缓存。滚动到公式 / 图表时 `mathInto` / `mermaidInto` 的
 *  动态 import 已是命中、渲染已是查表——首露不再卡那几毫秒。
 *
 *  渲染本身留在 JS（KaTeX / Mermaid 是 JS 库，见 ADR-0008 的边界），
 *  Rust 负责「识别 + 决策」，符合「每帧路径不跨进程」的约束。 */

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
};

function whenIdle(run: () => void): void {
  const idle = (window as IdleWindow).requestIdleCallback;
  if (idle) idle(run, { timeout: 1200 });
  else window.setTimeout(run, 64);
}

/** 一批待渲染的公式 / 图表，按 kind 去重后交给各自的渲染器。 */
export function prewarmBlocks(blocks: readonly PreparedBlock[]): void {
  if (blocks.length === 0) return;
  // 官网内嵌演示走公网：预取只对本地桌面版有意义。演示里后台标签页的图表预取
  // 会把 Mermaid（约 2MB 原始体积）在首屏阶段一起拉下来，拖慢冷启动；
  // 改为真正切到那篇文档 / 渲染到该块时再按需加载。
  if ((window as unknown as { __TALC_BROWSER_DEMO__?: boolean }).__TALC_BROWSER_DEMO__) return;
  const math = blocks.filter((block) => block.kind === "math");
  const mermaid = blocks.filter((block) => block.kind === "mermaid");
  if (math.length === 0 && mermaid.length === 0) return;

  whenIdle(() => {
    if (math.length > 0) {
      void import("./katex").then(({ renderMath }) => {
        for (const block of math) renderMath(block.code, block.display);
      });
    }
    if (mermaid.length > 0) {
      void import("./mermaid").then(({ renderMermaid }) => {
        for (const block of mermaid) void renderMermaid(block.code);
      });
    }
  });
}
