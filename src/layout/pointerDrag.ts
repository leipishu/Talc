/** 在元素上做一次指针拖拽，返回收尾函数。
 *
 *  两头都要顾：
 *  - **指针捕获**（`setPointerCapture`）让鼠标移出窗口后仍能收到 move/up——
 *    否则松手时 `pointerup` 收不到，监听永远挂着，「手松了它还在走」。
 *  - **监听挂在 window 上**，不挂在元素上：拖动会改布局，元素可能被重建，
 *    挂在元素上的监听会跟着一起没，表现就是「按住不动」。
 *    挂在 window 上不受重建影响，事件从被捕获的元素冒泡上来照样收得到。
 *
 *  再加一道保险：`pointermove` 里发现 `buttons === 0`（鼠标已经松开，只是 up 丢了）
 *  就主动收尾；窗口失焦（切到别的应用）也收。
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
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    window.removeEventListener("blur", stop);
    if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
    onStop();
  };

  const onMove = (event: PointerEvent): void => {
    // 鼠标已经松开但 up 丢了（比如在窗口外松的）：别继续跟
    if (event.pointerId === pointerId && event.buttons === 0) {
      stop();
      return;
    }
    move(event);
  };

  // 捕获失败（指针已抬起、元素已卸载）不该让整次拖拽崩掉
  try {
    handle.setPointerCapture(pointerId);
  } catch {
    /* 没有捕获也能拖，只是窗口外松开要靠 buttons === 0 兜底 */
  }

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
  window.addEventListener("blur", stop);
  return stop;
}
