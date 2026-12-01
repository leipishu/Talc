import { For, Show } from "solid-js";
import { currentMode, fileName, patch, rootName, sessions } from "../../app/modes";
import { MODES } from "../../app/modes/registry";
import type { ModeId } from "../../app/modes/types";
import { setSettingsOpen, toggleImmersive } from "../../app/settings";
import { cycleTheme, theme } from "../../app/store";
import { t } from "../../i18n";
import { IconFocus, IconGear, IconMoon, IconSidebar, IconSun } from "../icons";
import { ModeMenu } from "./ModeMenu";
import { WindowControls } from "./WindowControls";

function Brand() {
  return (
    <span class="brand" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18">
        <circle cx="3" cy="9" r="1.7" fill="#e0a458" />
        <path
          d="M5 7.9h10M5 9h10M5 10.1h10"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
        />
      </svg>
    </span>
  );
}

function ViewSwitch(props: { id: ModeId }) {
  return (
    <div class="seg" role="tablist" aria-label="视图">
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

function DocPath(props: { id: ModeId }) {
  return (
    <>
      <Show when={rootName(props.id)}>
        {(name) => (
          <>
            <span class="tb-slash">›</span>
            <span class="tb-root">{name()}</span>
          </>
        )}
      </Show>
      <span class="tb-slash">›</span>
      <span class="tb-doc">{fileName(props.id)}</span>
      <Show when={sessions[props.id].dirty}>
        <span class="tb-dirty" title={t("app.unsaved")} />
      </Show>
    </>
  );
}

function RightActions(props: { id: ModeId }) {
  return (
    <>
      <Show when={MODES[props.id].tools.length > 0}>
        <button
          class="icon-btn"
          title={t("panel.collapse")}
          classList={{ "is-on": sessions[props.id].panelOpen }}
          onClick={() => patch(props.id, { panelOpen: !sessions[props.id].panelOpen })}
        >
          <IconSidebar />
        </button>
      </Show>
      <button class="icon-btn" title={t("cmd.immersive")} onClick={toggleImmersive}>
        <IconFocus />
      </button>
      <button class="icon-btn" title={t("theme.toggle")} onClick={cycleTheme}>
        <Show when={theme() === "dark"} fallback={<IconSun />}>
          <IconMoon />
        </Show>
      </button>
      <button class="icon-btn" title={t("cmd.settings")} onClick={() => setSettingsOpen(true)}>
        <IconGear />
      </button>
    </>
  );
}

export function TitleBar() {
  const id = () => currentMode();

  return (
    <header class="titlebar" data-tauri-drag-region>
      <div class="tb-left" data-tauri-drag-region>
        <Brand />
        <ModeMenu />
        <Show when={id()}>{(mode) => <DocPath id={mode()} />}</Show>
      </div>

      <div class="tb-center" data-tauri-drag-region>
        <Show when={id()}>{(mode) => <ViewSwitch id={mode()} />}</Show>
      </div>

      <div class="tb-right">
        <Show when={id()}>{(mode) => <RightActions id={mode()} />}</Show>
        <WindowControls />
      </div>
    </header>
  );
}
