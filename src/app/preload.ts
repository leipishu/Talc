import { PRELOAD } from "./modes/registry";

/** 同时取几块。串行会把首屏之后的空档拉成一条长队，全并发又会和首帧抢带宽；
 *  3 路在两者之间——本地 dev server 上通常两三轮就取完。 */
const LANES = 3;

/** 窗口露面的信号。`main.tsx` 在 `app:revealed` 之后派发一次。 */
export const REVEALED_EVENT = "talc:revealed";

/** 露面信号万一没来（首屏块取不回来走兜底路径），也别把预取永远挂着。 */
const FALLBACK_MS = 3000;

/** 露面之后再动手：预取的意义是"下一步不用等"，而不是"和首屏抢那几百 KB"。
 *  实测（`pnpm bench:boot`）里，提前预取会让启动阶段的请求数从个位数涨到七十多，
 *  首屏字节数也跟着上去——用户第一眼看到界面的时间反而更晚。 */
function afterReveal(run: () => void): void {
  let fired = false;
  const fire = (): void => {
    if (fired) return;
    fired = true;
    window.clearTimeout(timer);
    run();
  };
  const timer = window.setTimeout(fire, FALLBACK_MS);
  if (performance.getEntriesByName("app:revealed", "mark").length > 0) {
    fire();
    return;
  }
  window.addEventListener(REVEALED_EVENT, fire, { once: true });
}

/** 首帧之后把「下一步会用到」的 chunk 提前取回来。
 *
 *  启动包只留外壳，启动台、编辑器与各面板都成了独立块；如果什么都不做，
 *  第一次点开某个模式还要等一次下载 + 解析。这里在浏览器真正空闲时并发拉取，
 *  于是第一次切模式、第一次开编辑器都是直接就位。
 *
 *  失败无所谓：预取只是提前量，真正用到时 `Async` 会自己再请求一次。 */
export function prefetchChunks(): void {
  // 官网内嵌演示通过公网加载：首屏之后再并发预取全部模式与面板（上百个 chunk），
  // 会和正文渲染抢带宽，把「应用已经出来但内容还要等很久」放大成体感卡顿。
  // 演示里改为按需加载：切模式时真正用到哪块再取哪块，且取过之后命中缓存。
  if ((window as unknown as { __TALC_BROWSER_DEMO__?: boolean }).__TALC_BROWSER_DEMO__) {
    return;
  }
  const run = (): void => {
    const queue = [...PRELOAD];
    const lane = async (): Promise<void> => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          await next();
        } catch {
          // 预取失败不影响功能，真正用到时会重新请求
        }
      }
    };
    for (let i = 0; i < LANES; i += 1) void lane();
  };

  const idle = (): void => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: 1500 });
    } else {
      window.setTimeout(run, 400);
    }
  };

  afterReveal(idle);
}
