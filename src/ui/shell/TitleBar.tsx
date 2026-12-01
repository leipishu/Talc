import { getCurrentWindow } from "@tauri-apps/api/window";
import { For, Show } from "solid-js";
import { currentMode, fileName, patch, sessions } from "../../app/modes";
import { MODES } from "../../app/modes/registry";
import type { ModeId } from "../../app/modes/types";
import { setSettingsOpen } from "../../app/settings";
import { cycleTheme, docInfoOpen, setDocInfoOpen, theme } from "../../app/store";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import { TalcMark, TalcWordmark } from "../brand";
import { IconChevronDown, IconGear, IconMoon, IconSun } from "../icons";
import { ModeMenu } from "./ModeMenu";
import { WindowControls } from "./WindowControls";

function ViewSwitch(props: { id: ModeId }) {
  return (
    <div class="seg" role="tablist" aria-label={t("view.label")}>
      <For each={MODES[props.id].views}>
        {(view) => (
          <button
            class="seg__item"
            classList={{ "is-on": sessions[props.id].view === view }}
            role="tab"
            aria-selected={sessions[props.id].view === view}
            onClick={() => patch(props.id, { view })}
          >
            {t(`mode.${view}`)}
          </button>
        )}
      </For>
    </div>
  );
}

/** 居中的文档名：点开是文档属性，脏标记跟在名字后面。 */
function DocTitle(props: { id: ModeId }) {
  return (
    <button
      class="tb-doc"
      classList={{ "is-on": docInfoOpen() }}
      title={t("docinfo.open")}
      aria-expanded={docInfoOpen()}
      onClick={() => setDocInfoOpen(!docInfoOpen())}
    >
      <span class="tb-doc__name">{fileName(props.id)}</span>
      <Show when={sessions[props.id].dirty}>
        <span class="tb-dirty" title={t("app.unsaved")} />
      </Show>
      <IconChevronDown size={9} />
    </button>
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

      <Show when={id()}>{(mode) => <DocTitle id={mode()} />}</Show>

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
