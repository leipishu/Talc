import { resizeSplit } from "../store/pane";
import type { Rect } from "./layoutTree";

const BAR = 5;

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
 *  用位移算比例而不是读 `event.currentTarget`：Solid 把 pointerdown 委托到
 *  document 上，处理函数里 `currentTarget` 是 document，拿不到自己的父元素。 */
export function PaneSplitter(props: {
  splitId: string;
  dir: "row" | "col";
  rect: Rect;
  ratio: number;
}) {
  let bar: HTMLDivElement | undefined;
  let frame = 0;

  const onDown = (event: PointerEvent): void => {
    const grid = bar?.parentElement;
    if (!grid) return;

    const box = grid.getBoundingClientRect();
    const span = props.dir === "row" ? box.width * props.rect.w : box.height * props.rect.h;
    if (span <= 0) return;

    event.preventDefault();
    const vertical = props.dir === "row";
    const origin = vertical ? event.clientX : event.clientY;
    const start = props.ratio;
    document.body.classList.add(vertical ? "is-resizing" : "is-resizing-row");

    const move = (next: PointerEvent): void => {
      const delta = (vertical ? next.clientX : next.clientY) - origin;
      const ratio = start + delta / span;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        resizeSplit(props.splitId, ratio);
      });
    };

    const stop = (): void => {
      document.body.classList.remove("is-resizing", "is-resizing-row");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  return (
    <div
      ref={bar}
      class="ngrid__bar"
      classList={{ "is-col": props.dir === "col" }}
      style={place(props.dir, props.rect, props.ratio)}
      role="separator"
      aria-orientation={props.dir === "row" ? "vertical" : "horizontal"}
      onPointerDown={onDown}
    />
  );
}
