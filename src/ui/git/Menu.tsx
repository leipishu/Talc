import { For, Show, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { Portal } from "solid-js/web";

export interface MenuItem {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface MenuProps {
  items: MenuItem[];
  /** 触发器内容；默认是 `…` */
  label?: JSX.Element;
  title?: string;
  class?: string;
  align?: "left" | "right";
}

interface Point {
  top: number;
  left: number;
  right: number;
}

function anchor(trigger: HTMLButtonElement | undefined): Point {
  const rect = trigger?.getBoundingClientRect();
  if (!rect) return { top: 0, left: 8, right: 8 };
  return { top: rect.bottom + 4, left: rect.left, right: window.innerWidth - rect.right };
}

function panelStyle(point: Point, align: "left" | "right" | undefined): JSX.CSSProperties {
  return align === "right"
    ? { top: `${point.top}px`, right: `${Math.max(8, point.right)}px` }
    : { top: `${point.top}px`, left: `${Math.max(8, point.left)}px` };
}

function MenuPanel(props: {
  items: MenuItem[];
  style: JSX.CSSProperties;
  onClose: () => void;
  setPanel: (el: HTMLDivElement) => void;
}) {
  return (
    <Portal>
      <div
        class="gitmenu"
        role="menu"
        ref={(el) => props.setPanel(el)}
        style={props.style}
        onClick={(event) => event.stopPropagation()}
      >
        <For each={props.items}>
          {(item) => (
            <button
              type="button"
              role="menuitem"
              class="gitmenu__item"
              classList={{ "is-danger": item.danger === true }}
              disabled={item.disabled === true}
              onClick={() => {
                props.onClose();
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          )}
        </For>
      </div>
    </Portal>
  );
}

/** 轻量下拉菜单：Portal 到 body 并用 fixed 定位，避免被侧栏滚动容器裁掉。 */
export function Menu(props: MenuProps) {
  const [open, setOpen] = createSignal(false);
  const [point, setPoint] = createSignal<Point>({ top: 0, left: 8, right: 8 });
  let trigger: HTMLButtonElement | undefined;
  let panel: HTMLDivElement | undefined;

  const close = () => {
    setOpen(false);
    panel = undefined;
  };

  const toggle = (event: MouseEvent) => {
    event.stopPropagation();
    if (open()) {
      close();
      return;
    }
    setPoint(anchor(trigger));
    setOpen(true);
  };

  // 菜单项在 Portal 里，不在触发器内：按下时若把它当成"外部"提前关掉，
  // 后续的 click 落在已卸载的节点上，动作就丢了
  const onPointer = (event: MouseEvent) => {
    if (!open()) return;
    const target = event.target as Node | null;
    if (!target || trigger?.contains(target) || panel?.contains(target)) return;
    close();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
  };

  onMount(() => {
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
  });
  onCleanup(() => {
    document.removeEventListener("mousedown", onPointer);
    document.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <button
        ref={trigger}
        type="button"
        class={props.class ?? "git-mini"}
        title={props.title}
        aria-haspopup="menu"
        aria-expanded={open()}
        onClick={toggle}
      >
        {props.label ?? "…"}
      </button>
      <Show when={open()}>
        <MenuPanel
          items={props.items}
          style={panelStyle(point(), props.align)}
          onClose={close}
          setPanel={(el) => (panel = el)}
        />
      </Show>
    </>
  );
}
