import { createSignal, onCleanup } from "solid-js";

/** 源码模式下编辑器与预览之间的分隔条。
 *  拖动只改会话里的宽度，样式由内联 width 驱动，不触发重新布局以外的开销。 */
export function Splitter(props: { width: () => number; onResize: (width: number) => void }) {
  const [dragging, setDragging] = createSignal(false);

  const clamp = (value: number) => {
    const max = Math.round(window.innerWidth * 0.7);
    return Math.min(Math.max(260, value), Math.max(280, max));
  };

  const start = (event: PointerEvent) => {
    event.preventDefault();
    const originX = event.clientX;
    const originWidth = props.width();
    setDragging(true);
    document.body.classList.add("is-resizing");

    const move = (moveEvent: PointerEvent) => {
      props.onResize(clamp(originWidth - (moveEvent.clientX - originX)));
    };
    const stop = () => {
      setDragging(false);
      document.body.classList.remove("is-resizing");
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
      classList={{ "is-dragging": dragging() }}
      role="separator"
      aria-orientation="vertical"
      onPointerDown={start}
      onDblClick={() => props.onResize(380)}
    />
  );
}
