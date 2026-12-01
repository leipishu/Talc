import { For, Show, createMemo, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import { currentMode, enterRoute, MODE_IDS, rootName } from "../../app/modes";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { IconChevronDown, IconHome } from "../icons";

/** 模式面包屑：一步切换，会话各自保留。 */
export function ModeMenu() {
  const [open, setOpen] = createSignal(false);
  const current = createMemo(() => {
    const id = currentMode();
    return id ? MODES[id] : null;
  });
  const repo = () => {
    const id = currentMode();
    return id ? rootName(id) : null;
  };
  const close = () => setOpen(false);

  return (
    <div class="mode-menu">
      <button
        class="crumb"
        classList={{ "is-open": open() }}
        aria-haspopup="menu"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <b>{current()?.label ?? t("mode.home")}</b>
        <Show when={repo()}>{(name) => <span>{name()}</span>}</Show>
        <IconChevronDown size={10} />
      </button>

      <Show when={open()}>
        <div class="mode-menu__scrim" onClick={close} />
        <div class="mode-menu__pop" role="menu">
          <button
            class="mode-menu__item"
            onClick={() => {
              close();
              enterRoute("home");
            }}
          >
            <IconHome size={14} />
            <span>{t("mode.home")}</span>
          </button>
          <div class="mode-menu__rule" />
          <For each={MODE_IDS}>
            {(id) => (
              <button
                class="mode-menu__item"
                classList={{ "is-on": current()?.id === id }}
                onClick={() => {
                  close();
                  enterRoute(id);
                }}
              >
                <Dynamic component={MODES[id].icon} size={14} />
                <span>{MODES[id].label}</span>
                <em>{MODES[id].blurb}</em>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
