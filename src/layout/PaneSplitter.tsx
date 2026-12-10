import { onCleanup } from "solid-js";
import type { Rect } from "./layoutTree";
import { beginPointerDrag } from "./pointerDrag";

const BAR = 5;
/** 一栏最窄占到这个比例就停手：拖到 0 会让分隔条贴着边，再也抓不回来。 */
const MIN_RATIO = 0.15;
const MAX_RATIO = 0.85;

const percent = (value: number): string => `${(value * 100).toFixed(4)}%`;

/** 分隔条绝对定位在接缝上。`rect` 是它所属分屏在容器里的占比，
 *  拖动时把指针位移换算回这个矩形内的比例——嵌套分屏也不会算错。 */
function place(dir: "row" | "col", rect: Rect, ratio: number): Record<string, string> {
  if (dir === "row") {
    return {
      left: `calc(${percent(rect.x + rect.w * ratio)} - ${BAR / 2}px)`,
      top: percent(rect.y),
      width: `${BAR}px`,
      height: percent(rect.h),
    };
  }
  return {
    left: percent(rect.x),
    top: `calc(${percent(rect.y + rect.h * ratio)} - ${BAR / 2}px)`,
    width: percent(rect.w),
    height: `${BAR}px`,
  };
}

/** 分屏分隔条。拖动只改比例，不重建任何子树；每帧最多提交一次。
 *
 *  笔记与博客共用这一份：几何、夹紧、指针捕获都一样，只有样式类与
 *  "比例写回哪棵布局树"不同，由 `class` 与 `onResize` 传进来。
 *
 *  **用指针捕获，不在 window 上听。** 之前用 window 的 pointermove/up：
 *  鼠标移到窗口外再松开，up 收不到，监听就永远挂着——表现是「手松了它还在走」，
 *  下一次按下又多挂一份，两份同时改比例，就成了「拖不动、过一会儿突然跳」。
 *  捕获之后事件一定回到这根条子上，`pointercancel` / `lostpointercapture`
 *  也会送到，切窗口、系统接管触摸都能收尾。 */
export function PaneSplitter(props: {
  splitId: string;
  dir: "row" | "col";
  rect: Rect;
  ratio: number;
  class: string;
  onResize: (splitId: string, ratio: number) => void;
}) {
  let bar: HTMLDivElement | undefined;
  let frame = 0;
  // 当前这次拖拽的收尾函数；组件卸载时也要能收
  let stopDrag: (() => void) | null = null;

  const onDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const handle = bar;
    const grid = handle?.parentElement;
    if (!handle || !grid) return;

    const box = grid.getBoundingClientRect();
    const span = props.dir === "row" ? box.width * props.rect.w : box.height * props.rect.h;
    if (span <= 0) return;

    // 上一次没收到 up：先收干净，别让两个 move 同时改比例
    stopDrag?.();

    event.preventDefault();
    const vertical = props.dir === "row";
    const origin = vertical ? event.clientX : event.clientY;
    const startRatio = props.ratio;
    let latest = startRatio;
    document.body.classList.add(vertical ? "is-resizing" : "is-resizing-row");

    const flush = (): void => {
      frame = 0;
      props.onResize(props.splitId, latest);
    };

    const move = (next: PointerEvent): void => {
      if (next.pointerId !== event.pointerId) return;
      const delta = (vertical ? next.clientX : next.clientY) - origin;
      const raw = startRatio + delta / span;
      latest = Math.min(Math.max(raw, MIN_RATIO), MAX_RATIO);
      // 一帧只提交一次，但用最新值：丢中间帧，不丢最后那个位置
      if (frame) return;
      frame = requestAnimationFrame(flush);
    };

    stopDrag = beginPointerDrag(handle, event.pointerId, move, () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      document.body.classList.remove("is-resizing", "is-resizing-row");
      stopDrag = null;
    });
  };

  onCleanup(() => stopDrag?.());

  return (
    <div
      ref={bar}
      class={props.class}
      classList={{ "is-col": props.dir === "col" }}
      style={place(props.dir, props.rect, props.ratio)}
      role="separator"
      aria-orientation={props.dir === "row" ? "vertical" : "horizontal"}
      onPointerDown={onDown}
    />
  );
}
