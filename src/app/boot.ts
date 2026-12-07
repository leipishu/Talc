import { createSignal } from "solid-js";

/** 窗口露面这件事本身是个信号：首屏画完、窗口显示之后，才轮到快捷键、生命周期
 *  与覆盖层这些"不急但要早"的东西。
 *
 *  为什么不让 App 自己计时：`setTimeout` 落在同一轮渲染之后，会和露面抢主线程——
 *  异步块开始求值时正好是浏览器要提交首帧的时刻，白白把露面推后几十毫秒。
 *  由 `main.tsx` 在 reveal 里显式置位，时序就只有一个来源。 */
const [shellReady, setShellReady] = createSignal(false);

export { shellReady };

export function markRevealed(): void {
  setShellReady(true);
}
