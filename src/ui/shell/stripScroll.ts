/** 标签条只有一行：竖向滚轮不该什么都不发生，空白处按住还应该能拖着走。 */

function wheel(el: HTMLDivElement, event: WheelEvent): void {
  if (el.scrollWidth <= el.clientWidth) return;

  // 竖向滚轮转成横向；已经能横向滚的时候才接管，否则让页面自己滚
  const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  if (delta === 0) return;

  event.preventDefault();
  el.scrollLeft += delta;
}

function pan(el: HTMLDivElement, event: PointerEvent): void {
  // 按在标签上是"拖标签"，这里不抢
  if (event.button !== 0 || event.target !== el) return;
  if (el.scrollWidth <= el.clientWidth) return;

  const startX = event.clientX;
  const startLeft = el.scrollLeft;

  const move = (moveEvent: PointerEvent) => {
    el.scrollLeft = startLeft - (moveEvent.clientX - startX);
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    el.classList.remove("is-panning");
  };

  el.classList.add("is-panning");
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

// ref 回调可能被重复调用，重复挂监听会让一次滚轮滚两倍距离
const ATTACHED = new WeakSet<HTMLDivElement>();

/** 挂到标签条上。用原生监听而不是 JSX 属性：wheel 要 preventDefault，
 *  必须显式声明非 passive。 */
export function attachStrip(el: HTMLDivElement): void {
  if (ATTACHED.has(el)) return;
  ATTACHED.add(el);

  el.addEventListener("wheel", (event) => wheel(el, event), { passive: false });
  el.addEventListener("pointerdown", (event) => pan(el, event));
}
