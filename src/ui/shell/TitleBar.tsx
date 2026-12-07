import { getCurrentWindow } from "@tauri-apps/api/window";
import { For, Show } from "solid-js";
import { currentMode, focusPane, paneTab, paneView, patch, setTabView } from "../../app/modes";
import { MODES } from "../../app/modes/registry";
import type { ModeId } from "../../app/modes/types";
import { setSettingsOpen } from "../../app/settings";
import { cycleTheme, theme } from "../../app/store";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc/desktop";
import { TalcMark, TalcWordmark } from "../brand";
import { IconGear, IconMoon, IconSun } from "../icons";
import { ModeMenu } from "./ModeMenu";
import { RootSwitch } from "./RootSwitch";
import { WindowControls } from "./WindowControls";

/** 视图切换跟着焦点栏走：切的是"这一栏正在看的这一篇"，与笔记的顶栏一致。
 *  两栏各带一档，改一边不会把另一边也改掉。 */
function ViewSwitch(props: { id: ModeId }) {
  const pane = () => focusPane(props.id);
  const current = () => paneView(props.id, pane());

  return (
    <div class="seg" role="tablist" aria-label={t("view.label")}>
      <For each={MODES[props.id].views}>
        {(view) => (
          <button
            class="seg__item"
            classList={{ "is-on": current() === view }}
            role="tab"
            aria-selected={current() === view}
            onClick={() => {
              const tabId = paneTab(props.id, pane());
              // 还没开文件时只改会话默认值：下一篇打开就是这一档
              if (tabId) setTabView(props.id, tabId, view);
              else patch(props.id, { view });
            }}
          >
            {t(`mode.${view}`)}
          </button>
        )}
      </For>
    </div>
  );
}

/** 顶栏整条都能拖。Tauri 自带的 data-tauri-drag-region 只在"正好点到带属性的那个元素"
 *  时生效——点到品牌字样、留白、右侧空白都不会动，所以这里自己接管：
 *  除了按钮和输入框，按哪儿都能拖。 */
function startDrag(event: PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest("button, input, textarea, select, a")) return;
  void getCurrentWindow().startDragging();
}

/** 顶栏只放全局的东西：品牌、模式、文件夹、视图切换、主题与设置。
 *  文件名与多开标签交给下面的标签条，不再挤这一行。 */
export function TitleBar() {
  const id = () => currentMode();

  return (
    <header class="titlebar" onPointerDown={startDrag}>
      <span class="brand" aria-label="Talc">
        <span class="brand__mark">
          <TalcMark size={18} />
        </span>
        <span class="brand__word">
          <TalcWordmark height={15} />
        </span>
      </span>

      <ModeMenu />
      <RootSwitch />

      <div class="tb-right">
        <Show when={id()}>{(mode) => <ViewSwitch id={mode()} />}</Show>
        <button class="icon-btn" title={t("theme.toggle")} onClick={cycleTheme}>
          <Show when={theme() === "dark"} fallback={<IconSun />}>
            <IconMoon />
          </Show>
        </button>
        <button class="icon-btn" title={t("cmd.settings")} onClick={() => setSettingsOpen(true)}>
          <IconGear />
        </button>
        <WindowControls />
      </div>
    </header>
  );
}
