import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { IconChevronDown } from "./icons";

/** 下拉选择。
 *
 *  不用原生 `<select>`：展开后的那一块由系统绘制，WebView 里是浅灰底 + 系统字体，
 *  和界面完全不是一套东西，CSS 也改不动（`option` 的样式在 Chromium/WebView2 上
 *  基本被忽略）。这里自己画：触发按钮沿用 `.select` 的外观，列表挂在 body 上，
 *  键盘可上下移动、回车选中、Esc 关闭。 */

export interface SelectOption {
  id: string;
  label: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (id: string) => void;
  /** 无障碍名；触发按钮上没有可见文字标签，靠它 */
  label: string;
  class?: string;
  disabled?: boolean;
}

interface Box {
  left: number;
  top: number;
  width: number;
  up: boolean;
}

/** 键盘：按钮上按下箭头/回车/空格打开，列表里上下移动、回车选中、Esc 收起。 */
function createKeys(host: {
  options: () => SelectOption[];
  active: () => number;
  setActive: (index: number) => void;
  openMenu: () => void;
  close: (focus?: boolean) => void;
  pick: (id: string) => void;
}) {
  const move = (delta: number): void => {
    const total = host.options().length;
    if (total === 0) return;
    host.setActive((host.active() + delta + total) % total);
  };

  const onTriggerKey = (event: KeyboardEvent): void => {
    if (event.key !== "ArrowDown" && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    host.openMenu();
  };

  const onMenuKey = (event: KeyboardEvent): void => {
    const key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      move(key === "ArrowDown" ? 1 : -1);
    } else if (key === "Home" || key === "End") {
      event.preventDefault();
      host.setActive(key === "Home" ? 0 : host.options().length - 1);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      const option = host.options()[host.active()];
      if (option) host.pick(option.id);
    } else if (key === "Escape") {
      event.preventDefault();
      host.close();
    } else if (key === "Tab") {
      host.close(false);
    }
  };

  return { onTriggerKey, onMenuKey };
}

/** 点外面收起、窗口变化时重新定位。挂的是 document/window 上的监听，
 *  所以必须跟着组件一起摘掉。 */
function useDismiss(opts: {
  open: () => boolean;
  close: (focus?: boolean) => void;
  place: () => void;
  refs: () => { trigger?: HTMLButtonElement; menu?: HTMLDivElement };
}) {
  onMount(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null;
      const { trigger, menu } = opts.refs();
      if (!target || !opts.open()) return;
      if (menu?.contains(target) || trigger?.contains(target)) return;
      opts.close(false);
    };
    const onReflow = (): void => {
      if (opts.open()) opts.place();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", onReflow);
    window.addEventListener("scroll", onReflow, true);
    onCleanup(() => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", onReflow);
      window.removeEventListener("scroll", onReflow, true);
    });
  });
}

/** 开合、定位与键盘。和渲染分开：这段逻辑跟"画成什么样"无关。 */
function useSelect(props: SelectProps) {
  const [open, setOpen] = createSignal(false);
  const [active, setActive] = createSignal(0);
  const [box, setBox] = createSignal<Box>({ left: 0, top: 0, width: 0, up: false });
  let trigger: HTMLButtonElement | undefined;
  let menu: HTMLDivElement | undefined;

  /** 贴着触发按钮放；下面放不下就翻到上面，用 transform 翻转而不是先量高度。 */
  const place = (): void => {
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const room = Math.min(280, props.options.length * 30 + 12);
    const up = rect.bottom + room > window.innerHeight - 8 && rect.top > room;
    setBox({ left: rect.left, top: up ? rect.top - 4 : rect.bottom + 4, width: rect.width, up });
  };

  const close = (focus = true): void => {
    setOpen(false);
    if (focus) trigger?.focus();
  };

  const openMenu = (): void => {
    place();
    const index = props.options.findIndex((option) => option.id === props.value);
    setActive(index < 0 ? 0 : index);
    setOpen(true);
    // 列表要接住键盘：等它挂上去再聚焦
    requestAnimationFrame(() => menu?.focus());
  };

  const pick = (id: string): void => {
    props.onChange(id);
    close();
  };

  useDismiss({ open, close, place, refs: () => ({ trigger, menu }) });

  const keys = createKeys({
    options: () => props.options,
    active,
    setActive,
    openMenu,
    close,
    pick,
  });

  return {
    open,
    active,
    setActive,
    box,
    close,
    openMenu,
    pick,
    ...keys,
    attachTrigger: (element: HTMLButtonElement) => {
      trigger = element;
    },
    attachMenu: (element: HTMLDivElement) => {
      menu = element;
    },
  };
}

function SelectMenu(props: {
  label: string;
  options: SelectOption[];
  value: string;
  active: number;
  box: Box;
  onHover: (index: number) => void;
  onPick: (id: string) => void;
  onKeyDown: (event: KeyboardEvent) => void;
  attach: (element: HTMLDivElement) => void;
}) {
  return (
    <Portal>
      <div
        ref={props.attach}
        class="sel__menu"
        role="listbox"
        tabindex="-1"
        aria-label={props.label}
        style={{
          left: `${props.box.left}px`,
          top: `${props.box.top}px`,
          "min-width": `${props.box.width}px`,
          transform: props.box.up ? "translateY(-100%)" : "none",
        }}
        onKeyDown={props.onKeyDown}
      >
        <For each={props.options}>
          {(option, index) => (
            <button
              type="button"
              class="sel__item"
              classList={{
                "is-on": option.id === props.value,
                "is-active": index() === props.active,
              }}
              role="option"
              aria-selected={option.id === props.value}
              onPointerEnter={() => props.onHover(index())}
              onClick={() => props.onPick(option.id)}
            >
              {option.label}
            </button>
          )}
        </For>
      </div>
    </Portal>
  );
}

export function Select(props: SelectProps) {
  const state = useSelect(props);
  const current = (): string =>
    props.options.find((option) => option.id === props.value)?.label ?? "";

  return (
    <>
      <button
        ref={state.attachTrigger}
        type="button"
        class={`select ${props.class ?? ""}`}
        disabled={props.disabled}
        aria-haspopup="listbox"
        aria-expanded={state.open()}
        aria-label={props.label}
        onClick={() => (state.open() ? state.close() : state.openMenu())}
        onKeyDown={state.onTriggerKey}
      >
        <span class="select__value">{current()}</span>
        <IconChevronDown size={10} />
      </button>

      <Show when={state.open()}>
        <SelectMenu
          label={props.label}
          options={props.options}
          value={props.value}
          active={state.active()}
          box={state.box()}
          onHover={state.setActive}
          onPick={state.pick}
          onKeyDown={state.onMenuKey}
          attach={state.attachMenu}
        />
      </Show>
    </>
  );
}
