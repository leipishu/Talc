import { createSignal } from "solid-js";
import { COLS, type CardLayout } from "./layout";

interface Ghost {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
}

export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Pending {
  id: string;
  w: number;
  h: number;
  pw: number;
  ph: number;
  title: string;
  grabX: number;
  grabY: number;
  startX: number;
  startY: number;
}

const GAP = 12;
const ROW = 104;

function metrics() {
  const grid = document.querySelector<HTMLElement>(".launcher__grid");
  if (!grid) return null;
  const rect = grid.getBoundingClientRect();
  return { rect, colW: (rect.width - GAP * (COLS - 1)) / COLS };
}

function cellAt(event: PointerEvent, pending: Pending): Slot | null {
  const m = metrics();
  if (!m) return null;
  const x = Math.round((event.clientX - pending.grabX - m.rect.left) / (m.colW + GAP));
  const y = Math.floor((event.clientY - pending.grabY - m.rect.top) / (ROW + GAP));
  return {
    x: Math.max(0, Math.min(x, COLS - pending.w)),
    y: Math.max(0, y),
    w: pending.w,
    h: pending.h,
  };
}

/** 指针拖动：按格子算落点，空位也能放；不用 HTML5 DnD，避免禁止光标。 */
export function createCardDrag(onDrop: (id: string, x: number, y: number) => void) {
  const [ghost, setGhost] = createSignal<Ghost | null>(null);
  const [slot, setSlot] = createSignal<Slot | null>(null);
  let pending: Pending | null = null;

  function move(event: PointerEvent): void {
    if (!pending) return;
    const far = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) > 4;
    if (!ghost() && !far) return;
    setGhost({
      id: pending.id,
      x: event.clientX - pending.grabX,
      y: event.clientY - pending.grabY,
      w: pending.pw,
      h: pending.ph,
      title: pending.title,
    });
    setSlot(cellAt(event, pending));
  }

  function stop(): void {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    document.body.classList.remove("is-dragging");
    pending = null;
    setGhost(null);
    setSlot(null);
  }

  function up(): void {
    const spot = slot();
    const current = pending;
    stop();
    if (current && spot) onDrop(current.id, spot.x, spot.y);
  }

  function begin(event: PointerEvent, item: CardLayout, title: string): void {
    if (event.button !== 0) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    pending = {
      id: item.id,
      w: item.w,
      h: item.h,
      pw: rect.width,
      ph: rect.height,
      title,
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      startX: event.clientX,
      startY: event.clientY,
    };
    document.body.classList.add("is-dragging");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  }

  return { ghost, slot, begin };
}
