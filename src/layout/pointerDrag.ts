/** 在元素上做一次指针拖拽：捕获指针、绑好 move，返回收尾函数。
 *
 *  为什么不用 window 上的 pointermove/up：鼠标移出窗口再松开，up 收不到，
 *  监听就永远挂着——「手松了它还在走」，下一次按下又多挂一份，两份同时改同一个值，
 *  就成了「拖不动、过一会儿突然跳」。捕获之后事件一定回到这个元素，
 *  `pointercancel` / `lostpointercapture` 也会送到（切窗口、系统接管触摸都走这两条）。
 *
 *  返回的收尾函数是幂等的：重复调用、在 `pointerup` 里再调一次都没事。 */
export function beginPointerDrag(
  handle: HTMLElement,
  pointerId: number,
  move: (event: PointerEvent) => void,
  onStop: () => void,
): () => void {
  let stopped = false;

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", stop);
    handle.removeEventListener("pointercancel", stop);
    handle.removeEventListener("lostpointercapture", stop);
    if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
    onStop();
  };

  // 捕获失败（指针已经抬起、元素已卸载）不该让整次拖拽崩掉，退化成普通监听
  try {
    handle.setPointerCapture(pointerId);
  } catch {
    /* 没有捕获也能拖，只是窗口外松开可能收不到 up */
  }
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
  handle.addEventListener("lostpointercapture", stop);
  return stop;
}
