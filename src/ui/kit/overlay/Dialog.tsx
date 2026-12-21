import { onCleanup, onMount, type JSX } from "solid-js";
import { Portal } from "solid-js/web";

/** 弹窗。RFC-0010 §3.4
 *
 *  收掉原来四套实现（.sheet / .gitsheet / .npalette / .addw）的外观，并且补上
 *  它们共同缺的三件事：
 *
 *   1. Portal —— 弹窗挂在 body 上。原来内联渲染，父级只要有 overflow: hidden
 *      就会把它裁掉，所以各个面板才要自己算 position: fixed 的偏移。
 *   2. 焦点陷阱 —— 弹窗开着时 Tab 不许跑到背后的工具栏上。
 *   3. inert —— 背景整棵树设成 inert，读屏与键盘都进不去。
 *
 *  调用方仍然自己决定"什么时候挂"（Show when={open}）；这里只管挂上之后的事。
 */

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.offsetParent !== null || element === document.activeElement,
  );
}

/** Tab 在首尾之间循环。 */
function trapTab(panel: HTMLElement, event: KeyboardEvent): void {
  const items = focusables(panel);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const head = items[0];
  const tail = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === head || active === panel)) {
    event.preventDefault();
    tail.focus();
  } else if (!event.shiftKey && active === tail) {
    event.preventDefault();
    head.focus();
  }
}

/** 挂载期间：背景 inert、焦点进入弹窗、退出时还焦点。
 *  inert 用计数：弹窗可以叠（Git 面板里再开 diff），内层关掉不能把外层也解冻。
 *
 *  按键不挂在 document 上，而是挂在弹窗元素自己身上（见 onKeyDown）：
 *  焦点本来就被锁在弹窗里，事件必然经过它；挂 document 反而会被应用级
 *  快捷键先一步吃掉。 */
let modalDepth = 0;

function useModal(panel: () => HTMLElement | undefined): void {
  onMount(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = document.getElementById("root");
    modalDepth += 1;
    if (root) root.inert = true;

    const target = panel();
    if (target) (focusables(target)[0] ?? target).focus();

    onCleanup(() => {
      modalDepth -= 1;
      if (root) root.inert = modalDepth > 0;
      previous?.focus();
    });
  });
}

export interface DialogProps {
  /** 无障碍名：弹窗没有可见标题时必须给 */
  label: string;
  onClose: () => void;
  size?: "sm" | "md" | "lg" | "wide";
  /** 居中（默认）或贴顶。命令面板按惯例贴顶，眼睛不用往下找 */
  place?: "center" | "top";
  /** 追加在 .ui-dialog 上的布局类（各弹窗自己的内部结构） */
  class?: string;
  /** 追加在弹窗面板上的内联样式（例如局部覆盖 `--press-scale`）。 */
  style?: JSX.CSSProperties;
  children: JSX.Element;
}

export function Dialog(props: DialogProps) {
  let panel: HTMLDivElement | undefined;
  useModal(() => panel);

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      props.onClose();
      return;
    }
    if (event.key === "Tab" && panel) trapTab(panel, event);
  };

  const cls = (): string =>
    ["ui-dialog", props.size ? `is-${props.size}` : "", props.class].filter(Boolean).join(" ");

  return (
    <Portal>
      <div
        class="ui-scrim"
        classList={{ "is-top": props.place === "top" }}
        onClick={() => props.onClose()}
      >
        <div
          ref={panel}
          class={cls()}
          style={props.style}
          role="dialog"
          aria-modal="true"
          aria-label={props.label}
          tabindex="-1"
          onKeyDown={onKeyDown}
          onClick={(event) => event.stopPropagation()}
        >
          {props.children}
        </div>
      </div>
    </Portal>
  );
}
