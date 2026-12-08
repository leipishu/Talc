/** tooltip 落点计算。纯函数：只吃矩形，不碰 DOM、不读窗口。
 *
 *  为什么单独拆出来：落点规则（夹紧左右边距、下方不够翻到上方、上下都不够压进视口）
 *  是这套 tooltip 里唯一能脱离浏览器验证的部分，和 `src/layout/dropZones.ts` 一样
 *  用单测锁住，剩下的 DOM 事件编排留给 `./tooltip`。
 */

export interface TipRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TipSize {
  width: number;
  height: number;
}

export interface TipPlaceInput {
  /** 锚点矩形，来自 getBoundingClientRect */
  anchor: TipRect;
  /** 气泡实测尺寸 */
  tip: TipSize;
  /** 视口尺寸 */
  viewport: TipSize;
  /** 气泡与锚点的间距 */
  gap?: number;
  /** 气泡与视口边缘的最小距离 */
  edge?: number;
}

export interface TipPlacement {
  /** 气泡中心的横坐标：CSS 用 translate(-50%) 对齐，所以这里给中心而不是左边 */
  left: number;
  /** 气泡顶边 */
  top: number;
  /** 气泡在锚点上方还是下方，供入场方向与调试用 */
  side: "top" | "bottom";
}

const GAP = 8;
const EDGE = 8;

/** 量不到尺寸（还没挂上、被 display:none 压掉）时返回 null，调用方据此放弃弹出。 */
export function placeTooltip(input: TipPlaceInput): TipPlacement | null {
  const { anchor, tip, viewport } = input;
  if (tip.width <= 0 || tip.height <= 0) return null;

  const gap = input.gap ?? GAP;
  const edge = input.edge ?? EDGE;

  const half = tip.width / 2;
  const center = anchor.left + anchor.width / 2;
  const minLeft = half + edge;
  const maxLeft = Math.max(minLeft, viewport.width - half - edge);
  const left = Math.min(maxLeft, Math.max(minLeft, center));

  const below = anchor.top + anchor.height + gap;
  const above = anchor.top - gap - tip.height;
  const fitsBelow = below + tip.height <= viewport.height - edge;
  const fitsAbove = above >= edge;

  let top: number;
  if (fitsBelow) {
    top = below;
  } else if (fitsAbove) {
    top = above;
  } else {
    // 上下都挤：贴着下边放，至少别把锚点整个盖住
    top = Math.max(edge, viewport.height - tip.height - edge);
  }

  return {
    left: Math.round(left),
    top: Math.round(top),
    side: top < anchor.top ? "top" : "bottom",
  };
}
