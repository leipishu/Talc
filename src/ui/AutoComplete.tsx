import { For, Show, createMemo, createSignal } from "solid-js";
import { Portal } from "solid-js/web";
import { useDismiss } from "./dismiss";
import { isImeKey } from "../app/ime";

interface AutoCompleteProps {
  value: string;
  suggestions: string[];
  placeholder: string;
  label: string;
  class?: string;
  onChange: (value: string) => void;
  onCommit: (value: string) => void;
}

interface Box {
  left: number;
  top: number;
  width: number;
  up: boolean;
}

/** 键盘：上下移动、回车选中候选或提交输入、Esc 收起。 */
type KeysHost = {
  open: () => boolean;
  reveal: () => void;
  close: () => void;
  matches: () => string[];
  active: () => number;
  setActive: (index: number) => void;
  commit: (value: string) => void;
  value: () => string;
};

function createKeys(host: KeysHost) {
  return (event: KeyboardEvent): void => {
    if (isImeKey(event)) return;
    const key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const wasOpen = host.open();
      if (!wasOpen) host.reveal();
      const total = host.matches().length;
      // 从收起态打开时停在第一项；已展开才移动，别把首项跳过去
      if (total && wasOpen) {
        host.setActive((host.active() + (key === "ArrowDown" ? 1 : -1) + total) % total);
      }
    } else if (key === "Enter") {
      event.preventDefault();
      const picked = host.open() ? host.matches()[host.active()] : undefined;
      host.commit(picked ?? host.value());
    } else if (key === "Escape") {
      host.close();
    }
  };
}

/** 候选列表挂在 body 上：属性条有 overflow，留在里面会被裁掉。
 *  外观沿用 Select 的 .sel__menu / .sel__item，和全应用同一套样式。 */
function SuggestMenu(props: {
  label: string;
  items: string[];
  active: number;
  box: Box;
  onHover: (index: number) => void;
  onPick: (value: string) => void;
  attach: (el: HTMLDivElement) => void;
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
      >
        <For each={props.items}>
          {(item, index) => (
            <button
              type="button"
              class="sel__item"
              classList={{ "is-active": index() === props.active }}
              role="option"
              aria-selected={index() === props.active}
              onPointerEnter={() => props.onHover(index())}
              onClick={() => props.onPick(item)}
            >
              {item}
            </button>
          )}
        </For>
      </div>
    </Portal>
  );
}

/** 开合、定位与键盘。原生 <datalist> 的展开层由系统绘制，CSS 改不动，
 *  这里自己画：输入时按子串过滤，点选或回车提交，其余沿用文本框外观。 */
function useAutoComplete(props: AutoCompleteProps) {
  const [open, setOpen] = createSignal(false);
  const [active, setActive] = createSignal(0);
  const [box, setBox] = createSignal<Box>({ left: 0, top: 0, width: 0, up: false });
  let input: HTMLInputElement | undefined;
  let menu: HTMLDivElement | undefined;

  const matches = createMemo(() => {
    const q = props.value.trim().toLowerCase();
    return q ? props.suggestions.filter((s) => s.toLowerCase().includes(q)) : props.suggestions;
  });

  const close = (): void => {
    setOpen(false);
  };

  const place = (): void => {
    if (!input) return;
    const rect = input.getBoundingClientRect();
    const room = Math.min(280, matches().length * 30 + 12);
    const up = rect.bottom + room > window.innerHeight - 8 && rect.top > room;
    setBox({ left: rect.left, top: up ? rect.top - 4 : rect.bottom + 4, width: rect.width, up });
  };

  useDismiss(close, { active: open, keep: () => [input, menu] });

  const reveal = (): void => {
    place();
    setActive(0);
    setOpen(true);
  };

  const commit = (value: string): void => {
    const next = value.trim();
    if (next) {
      props.onCommit(next);
      close();
    }
  };

  const onKeyDown = createKeys({
    open,
    reveal,
    close,
    matches,
    active,
    setActive,
    commit,
    value: () => props.value,
  });

  return {
    open,
    active,
    setActive,
    box,
    matches,
    reveal,
    commit,
    onKeyDown,
    attachInput: (el: HTMLInputElement) => {
      input = el;
    },
    attachMenu: (el: HTMLDivElement) => {
      menu = el;
    },
  };
}

export function AutoComplete(props: AutoCompleteProps) {
  const state = useAutoComplete(props);
  return (
    <>
      <input
        ref={state.attachInput}
        class={props.class ?? ""}
        value={props.value}
        placeholder={props.placeholder}
        aria-label={props.label}
        autocomplete="off"
        spellcheck={false}
        onInput={(event) => {
          props.onChange(event.currentTarget.value);
          state.reveal();
        }}
        onFocus={state.reveal}
        onKeyDown={state.onKeyDown}
      />
      <Show when={state.open() && state.matches().length > 0}>
        <SuggestMenu
          label={props.label}
          items={state.matches()}
          active={state.active()}
          box={state.box()}
          onHover={state.setActive}
          onPick={state.commit}
          attach={state.attachMenu}
        />
      </Show>
    </>
  );
}
