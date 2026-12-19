/** 落点预览的让位动画：用 FLIP 把行从旧位置平滑挪到新位置。
 *
 *  预览本身只改 CodeMirror 的块装饰，布局是一步到位的；直接看就是"啪"地
 *  跳一下。这里在派发前记下每行的视觉位置，派发后从旧位置动画到新位置，
 *  transform 不参与排版，所以高度图、落点判定都不受影响。 */

import type { EditorView } from "@codemirror/view";

const DURATION = 180;
const APPEAR_DURATION = 120;
const EASING = "cubic-bezier(0.32, 0.72, 0, 1)";

interface GapSnapshot {
  top: number;
  indentPx: number;
}

export interface FlipSnapshot {
  lines: Map<HTMLElement, number>;
  gap: GapSnapshot | null;
}

export class FlipAnimations {
  private list: Animation[] = [];

  track(animation: Animation): void {
    this.list.push(animation);
  }

  cancel(): void {
    for (const animation of this.list) animation.cancel();
    this.list = [];
  }
}

function prefersReducedMotion(): boolean {
  const mode = document.documentElement.dataset.motion;
  if (mode === "reduced") return true;
  if (mode === "full") return false;
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function children(view: EditorView): HTMLElement[] {
  return Array.from(view.contentDOM.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  );
}

function findGap(view: EditorView): HTMLElement | null {
  return children(view).find((child) => child.classList.contains("cm-list-gap")) ?? null;
}

function readIndent(element: HTMLElement): number {
  return Number.parseFloat(element.style.marginLeft) || 0;
}

/** 派发预览前记下当前视觉位置（包含正在跑的动画 transform）。 */
export function captureFlip(view: EditorView): FlipSnapshot {
  const lines = new Map<HTMLElement, number>();
  for (const child of children(view)) {
    if (child.classList.contains("cm-line")) {
      lines.set(child, child.getBoundingClientRect().top);
    }
  }
  const gap = findGap(view);
  return {
    lines,
    gap: gap ? { top: gap.getBoundingClientRect().top, indentPx: readIndent(gap) } : null,
  };
}

function animateGap(
  gap: HTMLElement,
  old: GapSnapshot | null,
  indentPx: number | null,
  flip: FlipAnimations,
): void {
  if (typeof gap.animate !== "function") return;
  if (!old) {
    flip.track(
      gap.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: APPEAR_DURATION,
        easing: EASING,
      }),
    );
    return;
  }
  const dy = old.top - gap.getBoundingClientRect().top;
  const targetIndent = indentPx ?? readIndent(gap);
  flip.track(
    gap.animate(
      [
        { transform: `translateY(${dy}px)`, marginLeft: `${old.indentPx}px` },
        { transform: "translateY(0)", marginLeft: `${targetIndent}px` },
      ],
      { duration: DURATION, easing: EASING },
    ),
  );
}

/** 派发预览后播放：所有还在的行与落点洞从旧视觉位置滑到新排版位置。 */
export function playFlip(
  view: EditorView,
  before: FlipSnapshot,
  flip: FlipAnimations,
  indentPx: number | null,
): void {
  if (prefersReducedMotion()) return;
  for (const child of children(view)) {
    if (!child.classList.contains("cm-line")) continue;
    const oldTop = before.lines.get(child);
    if (oldTop === undefined || typeof child.animate !== "function") continue;
    const dy = oldTop - child.getBoundingClientRect().top;
    if (Math.abs(dy) < 0.5) continue;
    flip.track(
      child.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], {
        duration: DURATION,
        easing: EASING,
      }),
    );
  }
  const gap = findGap(view);
  if (gap) animateGap(gap, before.gap, indentPx, flip);
}
