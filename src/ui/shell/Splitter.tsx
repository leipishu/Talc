import { createSignal, onCleanup } from "solid-js";

/** 可拖的分隔条。axis=x 是竖直的（左右分栏），axis=y 是水平的（上下分栏）。
 *  invert：副栏在右侧 / 下侧，往左 / 往上拖是变大。 */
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

  const clamp = (value: number) => {
    const min = props.min ?? 220;
    const limit = props.axis === "y" ? window.innerHeight : window.innerWidth;
    const max = props.max ?? Math.round(limit * 0.7);
    return Math.min(Math.max(min, value), Math.max(min + 40, max));
  };

  const start = (event: PointerEvent) => {
    event.preventDefault();
    const vertical = props.axis === "y";
    const origin = vertical ? event.clientY : event.clientX;
    const startSize = props.size();
    setDragging(true);
    document.body.classList.add(vertical ? "is-resizing-row" : "is-resizing");

    const move = (moveEvent: PointerEvent) => {
      const delta = (vertical ? moveEvent.clientY : moveEvent.clientX) - origin;
      props.onResize(clamp(startSize + (props.invert ? -delta : delta)));
    };
    const stop = () => {
      setDragging(false);
      document.body.classList.remove("is-resizing-row", "is-resizing");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    onCleanup(stop);
  };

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
