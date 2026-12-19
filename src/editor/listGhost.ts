import type { EditorView } from "@codemirror/view";
import type { Block } from "./listOrder";

export interface Ghost {
  element: HTMLDivElement;
  height: number;
}

function lineElement(view: EditorView, pos: number): HTMLElement | null {
  const { node } = view.domAtPos(pos, 1);
  const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
  return element?.closest<HTMLElement>(".cm-line") ?? null;
}

function blockLines(view: EditorView, block: Block): HTMLElement[] {
  const out: HTMLElement[] = [];
  const last = lineElement(view, block.to);
  let el = lineElement(view, block.from);
  while (el) {
    out.push(el);
    if (el === last) break;
    el = el.nextElementSibling instanceof HTMLElement ? el.nextElementSibling : null;
  }
  return out;
}

/** 把这一段的 DOM 复制成一张跟着指针走的卡片。 */
export function createGhost(view: EditorView, block: Block): Ghost {
  const element = document.createElement("div");
  element.className = "cm-list-ghost";
  const rect = view.contentDOM.getBoundingClientRect();
  element.style.width = `${Math.round(rect.width)}px`;
  for (const line of blockLines(view, block)) element.append(line.cloneNode(true));
  document.body.append(element);
  return { element, height: Math.round(element.getBoundingClientRect().height) };
}

export interface GhostPlacement {
  clientY: number;
  offsetY: number;
  indentPx: number;
  hint: string;
}

/** 卡片跟着指针走，缩进与提示随落点层级变化。 */
export function placeGhost(
  ghost: HTMLDivElement,
  view: EditorView,
  placement: GhostPlacement,
): void {
  const rect = view.contentDOM.getBoundingClientRect();
  const top = placement.clientY - placement.offsetY;
  ghost.style.width = `${Math.max(80, Math.round(rect.width - placement.indentPx))}px`;
  ghost.style.transform = `translate(${Math.round(rect.left + placement.indentPx)}px, ${Math.round(top)}px)`;
  ghost.dataset.hint = placement.hint;
}
