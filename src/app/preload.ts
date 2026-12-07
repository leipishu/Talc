import { PRELOAD } from "./modes/registry";

/** 同时取几块。串行会把首屏之后的空档拉成一条长队，全并发又会和首帧抢带宽；
 *  3 路在两者之间——本地 dev server 上通常两三轮就取完。 */
const LANES = 3;

/** 首帧之后把「下一步会用到」的 chunk 提前取回来。
 *
 *  启动包只留外壳，启动台、编辑器与各面板都成了独立块；如果什么都不做，
 *  第一次点开某个模式还要等一次下载 + 解析。这里在浏览器真正空闲时并发拉取，
 *  于是第一次切模式、第一次开编辑器都是直接就位。
 *
 *  失败无所谓：预取只是提前量，真正用到时 `Async` 会自己再请求一次。 */
export function prefetchChunks(): void {
  const run = () => {
    const queue = [...PRELOAD];
    const lane = async () => {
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

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 1500 });
  } else {
    window.setTimeout(run, 400);
  }
}
