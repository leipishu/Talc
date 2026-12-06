import { PRELOAD } from "./modes/registry";

/** 首帧之后把「下一步会用到」的 chunk 提前取回来。
 *
 *  启动包只留外壳，启动台、编辑器与各面板都成了独立块；如果什么都不做，
 *  第一次点开某个模式还要等一次下载 + 解析。这里在浏览器真正空闲时按顺序
 *  把它们拉下来，于是第一次切模式、第一次开编辑器都是直接就位。
 *
 *  失败无所谓：预取只是提前量，真正用到时 lazy 组件会自己再请求一次。 */
export function prefetchChunks(): void {
  const run = () => {
    void (async () => {
      for (const load of PRELOAD) {
        try {
          await load();
        } catch {
          // 预取失败不影响功能，真正用到时会重新请求
        }
      }
    })();
  };

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 1500 });
  } else {
    window.setTimeout(run, 400);
  }
}
