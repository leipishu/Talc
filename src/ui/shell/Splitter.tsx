import { createSignal, onCleanup } from "solid-js";
import { beginPointerDrag } from "../../layout/pointerDrag";

/** 可拖的分隔条。axis=x 是竖直的（左右分栏），axis=y 是水平的（上下分栏）。
 *  invert：副栏在右侧 / 下侧，往左 / 往上拖是变大。
 *
 *  拖拽靠 **指针捕获**（`setPointerCapture`）而不是 window 上的监听：
 *  捕获之后所有指针事件都发给这根条子，鼠标移到窗口外、甚至移到别的应用上
 *  松开，`pointerup` 也一定会送到——不然就会出现「松开手了还在跟着走」。
 *
 *  另外三个必须守住的：
 *  1. 上一次没收尾就再按下（比如系统吞掉了 up）→ 先把上一次收干净，
 *     否则两个 move 监听同时改同一个宽度，表现是「拖不动、过一会儿突然跳」。
 *  2. `pointercancel` / `lostpointercapture` 也要收尾：切窗口、触摸被系统接管都会走这两条。
 *  3. 只认左键，右键拖拽不该改布局。 */
export function Splitter(props: {
  axis?: "x" | "y";
  size: () => number;
  min?: number;
  max?: number;
  invert?: boolean;
  reset?: number;
  onResize: (size: number) => void;
}) {
  const [dragging, setDragging] = createSignal(false);
  // 当前这次拖拽的收尾函数；组件卸载时也要能收
  let stopDrag: (() => void) | null = null;

  const clamp = (value: number) => {
    const min = props.min ?? 220;
    const limit = props.axis === "y" ? window.innerHeight : window.innerWidth;
    const max = props.max ?? Math.round(limit * 0.7);
    return Math.min(Math.max(min, value), Math.max(min + 40, max));
  };

  const start = (event: PointerEvent) => {
    if (event.button !== 0) return;
    // 上一次没收到 up：先收掉，别让两个监听同时改宽度
    stopDrag?.();

    const handle = event.currentTarget as HTMLElement;
    const vertical = props.axis === "y";
    const origin = vertical ? event.clientY : event.clientX;
    const startSize = props.size();

    event.preventDefault();
    setDragging(true);
    document.body.classList.add(vertical ? "is-resizing-row" : "is-resizing");

    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      const delta = (vertical ? moveEvent.clientY : moveEvent.clientX) - origin;
      props.onResize(clamp(startSize + (props.invert ? -delta : delta)));
    };

    stopDrag = beginPointerDrag(handle, event.pointerId, move, () => {
      setDragging(false);
      document.body.classList.remove("is-resizing-row", "is-resizing");
      stopDrag = null;
    });
  };

  onCleanup(() => stopDrag?.());

  return (
    <div
      class="splitter"
      classList={{
        "splitter--y": props.axis === "y",
        "is-dragging": dragging(),
      }}
      role="separator"
      aria-orientation={props.axis === "y" ? "horizontal" : "vertical"}
      onPointerDown={start}
      onDblClick={() => props.onResize(props.reset ?? props.size())}
    />
  );
}
