/** 拿在手上的那块标签：真标签的 DOM 克隆，抬起、跟手、落位、淡出。
 *
 *  博客与笔记的拖拽语义不同——前者是"主栏 / 副栏"两组，后者是一棵布局树——
 *  但手上这一块的手感必须一致，所以动作只写一遍，落点判定各写各的。 */

/** 抬起时的放大倍数：跟手的那个就是真标签的克隆，只是"离了条"。 */
const LIFT = 1.04;

let held: HTMLElement | null = null;
let heldW = 0;
let heldH = 0;

function place(x: number, y: number): void {
  if (!held) return;
  // 注意合成顺序：独立的 scale 属性是乘在 transform 外面的，
  // 平移量会被缩放一起放大，所以要把目标位置先除掉 scale 再补回中心偏移。
  const tx = (x - (heldW * (1 - LIFT)) / 2) / LIFT;
  const ty = (y - (heldH * (1 - LIFT)) / 2) / LIFT;
  held.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
}

/** 克隆真标签并挂到 body 上：文字、关闭按钮、宽度、选中态都和条上一模一样。 */
export function liftTab(source: HTMLElement, rect: DOMRect): void {
  const node = source.cloneNode(true) as HTMLElement;
  // 来源类必须留着：关闭按钮的显隐挂在 `.ntab.is-on .ntab__close` 上，
  // 名字的省略号挂在 `.tab__name` 上——摘掉父类，手上这一块就成了空壳。
  node.classList.add("drag-ghost");
  node.removeAttribute("data-tab-index");
  node.removeAttribute("data-tab-id");
  node.removeAttribute("role");
  node.setAttribute("aria-hidden", "true");
  for (const tip of node.querySelectorAll("[data-tip]")) tip.removeAttribute("data-tip");
  node.removeAttribute("data-tip");
  node.style.width = `${rect.width}px`;
  node.style.height = `${rect.height}px`;
  // 来源可能自带定位（文件树的 .nrow 是 absolute + 内联 top/left）：不清掉的话
  // 幽灵会先被摆到原位置、再叠加跟手位移，看起来"不在鼠标下面"。
  node.style.top = "0px";
  node.style.left = "0px";
  node.style.right = "auto";
  node.style.bottom = "auto";
  document.body.append(node);

  held = node;
  heldW = rect.width;
  heldH = rect.height;
  place(rect.left, rect.top);
  // 下一帧再加抬起态，scale / 阴影才有过渡
  requestAnimationFrame(() => node.classList.add("is-lifted"));
}

/** 跟手。坐标是这块标签左上角该落在哪里（已经扣掉了抓取偏移）。 */
export function moveLifted(x: number, y: number): void {
  place(x, y);
}

/** 元素"真正落脚"的位置：标签条上的 FLIP 位移还在跑时，
 *  getBoundingClientRect 给的是动画中的位置，得把位移减掉才是终点。 */
function restingBox(el: HTMLElement): DOMRect {
  const box = el.getBoundingClientRect();
  const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return new DOMRect(box.left - matrix.e, box.top - matrix.f, box.width, box.height);
}

/** 松手后让这块飞到标签的新位置，落地即消失，看起来是"放回去了"。
 *  飞行途中先把真标签藏起来，否则会有两块同时出现在条上。
 *
 *  `scope` 限定去哪一栏里找目标标签：同一篇笔记可能同时开在两个窗格，
 *  全局查会把它塞进别人的位置。 */
export function settleTab(tabId: string, scope: ParentNode = document): void {
  const node = held;
  held = null;
  if (!node) return;

  requestAnimationFrame(() => {
    const target = scope.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(tabId)}"]`);
    const rect = target ? restingBox(target) : null;
    const land = () => {
      target?.classList.remove("is-settling");
      node.remove();
    };
    if (!rect || rect.width < 1) {
      node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: "forwards" }).onfinish =
        land;
      return;
    }
    target?.classList.add("is-settling");
    // 动画被打断时也得把真标签放回来
    window.setTimeout(() => target?.classList.remove("is-settling"), 400);
    const scale = rect.width / heldW;
    const tx = (rect.left - (heldW * (1 - scale)) / 2) / scale;
    const ty = (rect.top - (heldH * (1 - scale)) / 2) / scale;
    node
      .animate(
        [
          { transform: node.style.transform, scale: String(LIFT) },
          { transform: `translate3d(${tx}px, ${ty}px, 0)`, scale: String(scale) },
        ],
        { duration: 180, easing: "cubic-bezier(0.2, 0.85, 0.25, 1)", fill: "forwards" },
      )
      .addEventListener("finish", land);
  });
}

/** 取消（Esc / 拖到无效区域后放弃）：淡出即可，不必再飞回去。 */
export function dissolveTab(): void {
  const node = held;
  held = null;
  if (!node) return;
  node
    .animate(
      [
        { opacity: 1, scale: String(LIFT) },
        { opacity: 0, scale: String(LIFT) },
      ],
      {
        duration: 120,
        fill: "forwards",
      },
    )
    .addEventListener("finish", () => node.remove());
}
