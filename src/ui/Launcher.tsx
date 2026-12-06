import { Show } from "solid-js";
import { t } from "../i18n";
import { createLauncherActions } from "./launcher/actions";
import { Board, useBoardLayout } from "./launcher/board";
import { Header } from "./launcher/header";
import { Island } from "./launcher/island";
import { useLauncherKeys } from "./launcher/keys";
import { MinimalPanel } from "./launcher/minimal";
import { createLauncherState } from "./launcher/state";

/** 启动台：卡片仪表盘是默认视图，极简视图只留继续写与新建。
 *  右下角浮岛始终在：切视图、加组件、改尺寸、移除、恢复默认都在这里。 */
export function Launcher() {
  const state = createLauncherState();
  const actions = createLauncherActions(state);
  const board = useBoardLayout();
  let searchEl: HTMLInputElement | undefined;
  useLauncherKeys(state, actions, () => searchEl);

  return (
    <div class="launcher">
      <div class="launcher__stage">
        <Header
          state={state}
          minimal={state.view() === "minimal"}
          onRef={(el) => {
            searchEl = el;
          }}
        />
        <Show
          when={state.view() === "cards"}
          fallback={<MinimalPanel state={state} actions={actions} />}
        >
          <Board state={state} actions={actions} board={board} />
        </Show>
        <Show when={state.view() === "cards"}>
          <p class="launcher__nav">{t("launcher.nav")}</p>
        </Show>
      </div>

      <Island
        view={state.view()}
        onView={state.setView}
        available={board.available()}
        managed={board.managed()}
        onAdd={board.add}
        onResize={board.resizeById}
        onRemove={board.remove}
        onReset={board.reset}
      />
    </div>
  );
}
