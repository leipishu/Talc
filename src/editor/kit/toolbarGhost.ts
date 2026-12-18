import type { DockRect } from "./toolbarDock";

/** 幽灵离手时的放大倍数：与标签拖拽同一套手感 */
export const LIFT = 1.03;
/** 落位动画时长与曲线（与 --ease 同一条 Apple 式收起展开曲线） */
const SETTLE_MS = 240;
/** 吸附时收成一格、飞到落点的时长：节奏要快 */
const COLLAPSE_MS = 140;
const SETTLE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** 带缩放的位移：独立的 scale 属性乘在 transform 外面，平移量要先除掉它 */
export function translate(x: number, y: number, w: number, h: number, scale: number): string {
  const tx = (x - (w * (1 - scale)) / 2) / scale;
  const ty = (y - (h * (1 - scale)) / 2) / scale;
  return `translate3d(${tx}px, ${ty}px, 0)`;
}

/** 幽灵挂在 body 上：克隆真工具栏，保留横排 / 竖排方向，去掉拖拽态与提示 */
export function liftGhost(source: HTMLElement, rect: DOMRect): HTMLElement {
  const node = source.cloneNode(true) as HTMLElement;
  node.classList.remove("is-dock-bottom", "is-drag-source", "is-landing");
  node.classList.add("toolbar-ghost");
  node.removeAttribute("role");
  node.removeAttribute("aria-label");
  node.setAttribute("aria-hidden", "true");
  node.style.setProperty("--tb-scale", "1");
  node.style.width = `${rect.width}px`;
  node.style.height = `${rect.height}px`;
  for (const tip of node.querySelectorAll("[title]")) tip.removeAttribute("title");
  // 把手留在原工具栏上：幽灵收成一格时要露出的是第一个按钮，不是把手
  for (const grip of node.querySelectorAll(".toolbar__grip")) grip.classList.remove("is-on");
  document.body.append(node);
  return node;
}

/** 落位：幽灵滑向目标中心并淡出，真工具栏在它消失的那一刻现身 */
export function settleGhost(
  node: HTMLElement,
  size: { w: number; h: number },
  target: DockRect,
  onDone: () => void,
): void {
  const endScale = 0.94;
  const cx = target.x + target.width / 2 - (size.w * endScale) / 2;
  const cy = target.y + target.height / 2 - (size.h * endScale) / 2;
  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    node.remove();
    onDone();
  };
  const anim = node.animate(
    [
      { transform: node.style.transform, scale: String(LIFT), opacity: 1 },
      {
        transform: translate(cx, cy, size.w, size.h, endScale),
        scale: String(endScale),
        opacity: 0,
      },
    ],
    { duration: SETTLE_MS, easing: SETTLE_EASE, fill: "forwards" },
  );
  anim.addEventListener("finish", finish);
  // 动画被环境吞掉（窗口最小化等）时兜底收尾，避免预览残留
  window.setTimeout(finish, SETTLE_MS + 160);
}

/** 吸附：先把幽灵收成一格（第一个按钮）并快速飞到落点，交给真工具栏展开 */
export function collapseGhost(node: HTMLElement, cell: DockRect, onDone: () => void): void {
  const fromW = node.offsetWidth;
  const fromH = node.offsetHeight;
  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    onDone();
  };
  const anim = node.animate(
    [
      {
        transform: node.style.transform,
        scale: String(LIFT),
        width: `${fromW}px`,
        height: `${fromH}px`,
      },
      {
        transform: translate(cell.x, cell.y, cell.width, cell.height, 1),
        scale: "1",
        width: `${cell.width}px`,
        height: `${cell.height}px`,
      },
    ],
    { duration: COLLAPSE_MS, easing: SETTLE_EASE, fill: "forwards" },
  );
  anim.addEventListener("finish", finish);
  // 动画被环境吞掉时兜底收尾，避免卡在拖动中
  window.setTimeout(finish, COLLAPSE_MS + 160);
}
