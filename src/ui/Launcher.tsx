import { Show } from "solid-js";
import { t } from "../i18n";
import { createLauncherActions } from "./launcher/actions";
import { Board } from "./launcher/board";
import { Header } from "./launcher/header";
import { useLauncherKeys } from "./launcher/keys";
import { ListPanel } from "./launcher/list";
import { createLauncherState } from "./launcher/state";

/** 启动台：卡片 / 列表两种视图共用一套数据。
 *
 *  卡片视图是默认：继续上次占两格，旁边是打开入口，下面是每个仓库的卡片。
 *  列表视图保留原来的密度，仓库多时扫得更快。 */
export function Launcher() {
  const state = createLauncherState();
  const actions = createLauncherActions(state);
  let searchEl: HTMLInputElement | undefined;
  useLauncherKeys(state, actions, () => searchEl);

  return (
    <div class="launcher">
      <div class="launcher__stage">
        <Header
          state={state}
          onRef={(el) => {
            searchEl = el;
          }}
        />
        <Show
          when={state.view() === "cards"}
          fallback={<ListPanel state={state} actions={actions} />}
        >
          <Board state={state} actions={actions} />
        </Show>
        <p class="launcher__nav">{t("launcher.nav")}</p>
      </div>
    </div>
  );
}
