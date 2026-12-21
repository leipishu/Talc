import type { JSX } from "solid-js";

/** 新封面界面不跟随全局的按压缩放：卡片面积大，点一下缩了又弹回很突兀。
 *  在容器上把 `--press-scale` 置 1，内部所有 `.ui-hit` 的按压缩放都变成 1（等于没有动画）。 */
export const NO_PRESS = { "--press-scale": 1 } as JSX.CSSProperties;
