import { createSignal } from "solid-js";
import type { useBoardLayout } from "./board";
import type { CardLayout } from "./layout";

interface Ghost {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
}

/** 指针拖动：不用 HTML5 DnD。WebView 里 draggable 会显示禁止光标，
 *  而且 dragover 一旦有一层没接住就整块失效。这里自己跟 pointermove。 */
export function createCardDrag(board: ReturnType<typeof useBoardLayout>) {
  const [ghost, setGhost] = createSignal<Ghost | null>(null);
  let pending: Ghost | null = null;
  let lastTarget: string | null = null;

  function stop(): void {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    pending = null;
    lastTarget = null;
    setGhost(null);
  }

  function move(event: PointerEvent): void {
    if (!pending) return;
    if (!ghost()) {
      const far = Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > 4;
      if (!far) return;
    }
    setGhost({
      ...pending,
      x: event.clientX - pending.w / 2,
      y: event.clientY - pending.h / 2,
    });
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const target = (under?.closest("[data-card-id]") as HTMLElement | null)?.dataset.cardId;
    if (target && target !== pending.id && target !== lastTarget) {
      lastTarget = target;
      board.move(pending.id, target);
    }
  }

  function begin(event: PointerEvent, item: CardLayout, title: string): void {
    if (event.button !== 0) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    pending = {
      id: item.id,
      x: event.clientX,
      y: event.clientY,
      w: rect.width,
      h: rect.height,
      title,
    };
    lastTarget = null;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
  }

  return { ghost, begin };
}
