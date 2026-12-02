import { createSignal } from "solid-js";
import type { SplitSide } from "../../app/modes/types";

/** 正在拖的标签 id；标签条与编辑区都要读它，所以放在模块级。 */
export const [draggingTab, setDraggingTab] = createSignal<string | null>(null);

/** 拖到编辑区边缘时预判的落点，用来画高亮。 */
export const [dropSide, setDropSide] = createSignal<SplitSide | null>(null);

/** 指针落在编辑区的哪一侧；中间区域不算落点。 */
export function sideAt(event: DragEvent, box: DOMRect): SplitSide | null {
  const x = (event.clientX - box.left) / Math.max(1, box.width);
  const y = (event.clientY - box.top) / Math.max(1, box.height);
  if (x < 0.24) return "left";
  if (x > 0.76) return "right";
  if (y > 0.82) return "bottom";
  return null;
}
