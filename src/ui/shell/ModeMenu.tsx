import { For, Show, createMemo, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import { currentMode, enterRoute, MODE_IDS } from "../../app/modes";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { useDismiss } from "../dismiss";
import { IconChevronDown, IconHome } from "../icons";

/** 模式面包屑：一步切换，会话各自保留。 */
export function ModeMenu() {
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;
  const current = createMemo(() => {
    const id = currentMode();
    return id ? MODES[id] : null;
  });
  const close = () => setOpen(false);

  // 点别处收起用捕获阶段的 pointerdown，不用全屏 scrim：scrim 挂在顶栏下面，
  // 点击会冒泡到 TitleBar 的 onPointerDown → startDragging，Windows 上原生拖动
  // 把随后的 click 吃掉，菜单就关不掉。捕获阶段先于拖动执行，也不受层级影响。
  useDismiss(close, { active: open, keep: () => [root] });

  return (
    <div class="mode-menu" ref={(el) => (root = el)}>
      <button
        class="crumb"
        classList={{ "is-open": open() }}
        aria-haspopup="menu"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <b>{current()?.label ?? t("mode.home")}</b>
        <IconChevronDown size={10} />
      </button>

      <Show when={open()}>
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
