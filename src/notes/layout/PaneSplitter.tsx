import { resizeSplit } from "../store/pane";

/** 分屏分隔条。拖动只改比例，不重建任何子树；每帧最多提交一次。 */
export function PaneSplitter(props: { splitId: string; dir: "row" | "col" }) {
  let frame = 0;

  const onDown = (event: PointerEvent): void => {
    const handle = event.currentTarget as HTMLElement | null;
    const parent = handle?.parentElement;
    if (!parent) return;

    event.preventDefault();

    const move = (next: PointerEvent): void => {
      const rect = parent.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const ratio =
        props.dir === "row"
          ? (next.clientX - rect.left) / rect.width
          : (next.clientY - rect.top) / rect.height;

      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        resizeSplit(props.splitId, ratio);
      });
    };

    const stop = (): void => {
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
      class="nsplit"
      classList={{ "is-col": props.dir === "col" }}
      role="separator"
      aria-orientation={props.dir === "row" ? "vertical" : "horizontal"}
      onPointerDown={onDown}
    />
  );
}
