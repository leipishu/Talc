/** Pointer drag helper used by the sidebar resizer and the split divider. */
export function beginDrag(event: PointerEvent, onMove: (move: PointerEvent) => void): void {
  const target = event.currentTarget as HTMLElement;
  target.setPointerCapture(event.pointerId);

  const move = (next: PointerEvent) => onMove(next);
  const stop = () => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", stop);
  };

  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", stop);
  event.preventDefault();
}
