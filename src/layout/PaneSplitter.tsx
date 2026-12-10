import { onCleanup } from "solid-js";
import type { Rect, SplitLine } from "./layoutTree";
import { beginPointerDrag } from "./pointerDrag";

const BAR = 5;
/** 一栏最窄占到这个比例就停手：拖到 0 会让分隔条贴着边，再也抓不回来。 */
const MIN_RATIO = 0.15;
const MAX_RATIO = 0.85;

const percent = (value: number): string => `${(value * 100).toFixed(4)}%`;

/** 分隔条绝对定位在接缝上。`rect` 是它所属分屏在容器里的占比，
 *  拖动时把指针位移换算回这个矩形内的比例——嵌套分屏也不会算错。 */
function place(dir: "row" | "col", rect: Rect, ratio: number): Record<string, string> {
  if (dir === "row") {
    return {
      left: `calc(${percent(rect.x + rect.w * ratio)} - ${BAR / 2}px)`,
      top: percent(rect.y),
      width: `${BAR}px`,
      height: percent(rect.h),
    };
  }
  return {
    left: percent(rect.x),
    top: `calc(${percent(rect.y + rect.h * ratio)} - ${BAR / 2}px)`,
    width: percent(rect.w),
    height: `${BAR}px`,
  };
}

/** 按下之后的一次拖拽：基准（起点、跨度、起始比例）在按下这一刻定死，
 *  之后只把指针位移换算成比例，每帧最多提交一次——丢中间帧，不丢最后那个位置。
 *  跨度取自分屏所在的容器，所以嵌套分屏也不会算错。
 *  返回收尾函数；跨度算不出来（容器还没布局）时返回 null，这次按下就当没发生。 */
function beginResize(
  handle: HTMLDivElement,
  event: PointerEvent,
  line: SplitLine,
  commit: (ratio: number) => void,
): (() => void) | null {
  const area = handle.parentElement?.getBoundingClientRect();
  const vertical = line.dir === "row";
  const span = area ? (vertical ? area.width * line.rect.w : area.height * line.rect.h) : 0;
  if (!area || span <= 0) return null;

  event.preventDefault();
  const origin = vertical ? event.clientX : event.clientY;
  const start = line.ratio;
  let latest = start;
  let frame = 0;
  document.body.classList.add(vertical ? "is-resizing" : "is-resizing-row");

  const flush = (): void => {
    frame = 0;
    commit(latest);
  };

  const move = (next: PointerEvent): void => {
    if (next.pointerId !== event.pointerId) return;
    const delta = (vertical ? next.clientX : next.clientY) - origin;
    latest = Math.min(Math.max(start + delta / span, MIN_RATIO), MAX_RATIO);
    if (frame) return;
    frame = requestAnimationFrame(flush);
  };

  return beginPointerDrag(handle, event.pointerId, move, () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    document.body.classList.remove("is-resizing", "is-resizing-row");
  });
}

/** 分屏分隔条。拖动只改比例，不重建任何子树。
 *
 *  笔记与博客共用这一份：几何、夹紧、指针捕获都一样，只有样式类与
 *  "比例写回哪棵布局树"不同，由 `class` 与 `onResize` 传进来。
 *
 *  **调用方必须让同一个分隔条活过整次拖拽。** 几何（`splitLines`）每次布局
 *  变化都产出新对象，若按引用渲染（`<For each={splitLines(...)}>`），一改比例
 *  整批分隔条就被销毁重建，卸载时的 `onCleanup` 顺手把正在进行的拖拽收掉——
 *  表现就是「拖一下就停、指针按着也不动」。按分屏 id（稳定字符串）渲染，
 *  几何用 `line()` 现取，元素身份才不变。
 *
 *  **用指针捕获，不在 window 上听。** 之前用 window 的 pointermove/up：
 *  鼠标移到窗口外再松开，up 收不到，监听就永远挂着——表现是「手松了它还在走」，
 *  下一次按下又多挂一份，两份同时改比例，就成了「拖不动、过一会儿突然跳」。
 *  捕获之后事件一定回到这根条子上，`pointercancel` / `lostpointercapture`
 *  也会送到，切窗口、系统接管触摸都能收尾。 */
export function PaneSplitter(props: {
  splitId: string;
  /** 现取当前几何：分隔条不缓存 rect/ratio，免得布局一变就得换一个组件。 */
  line: () => SplitLine | undefined;
  class: string;
  onResize: (splitId: string, ratio: number) => void;
}) {
  let bar: HTMLDivElement | undefined;
  // 当前这次拖拽的收尾函数；组件卸载时也要能收
  let stopDrag: (() => void) | null = null;

  const dir = (): "row" | "col" => props.line()?.dir ?? "row";

  const box = (): Record<string, string> => {
    const line = props.line();
    return line ? place(line.dir, line.rect, line.ratio) : { display: "none" };
  };

  const onDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const line = props.line();
    const handle = bar;
    if (!line || !handle) return;

    // 上一次没收到 up：先收干净，别让两个 move 同时改比例
    stopDrag?.();
    const stop = beginResize(handle, event, line, (ratio) => props.onResize(props.splitId, ratio));
    stopDrag = stop
      ? () => {
          stop();
          stopDrag = null;
        }
      : null;
  };

  onCleanup(() => stopDrag?.());

  return (
    <div
      ref={bar}
      class={props.class}
      classList={{ "is-col": dir() === "col" }}
      style={box()}
      role="separator"
      aria-orientation={dir() === "row" ? "vertical" : "horizontal"}
      onPointerDown={onDown}
    />
  );
}
