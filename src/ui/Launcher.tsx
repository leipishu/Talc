import { createLauncherActions } from "./launcher/actions";
import { useLauncherKeys } from "./launcher/keys";
import { Hero, OpenPanel, RecentPanel } from "./launcher/panels";
import { createLauncherState } from "./launcher/state";
import { t } from "../i18n";

/** 启动台：一页工作区索引。
 *
 *  左边是最近用过的仓库（含「继续写」），右边按模式直接开新仓库。
 *  历史由 `app/workspaces` 维护，这里只负责筛选、排序与呈现。 */
export function Launcher() {
  const state = createLauncherState();
  const actions = createLauncherActions(state);
  let searchEl: HTMLInputElement | undefined;
  useLauncherKeys(state, actions, () => searchEl);

  return (
    <div class="launcher">
      <div class="launcher__stage">
        <Hero
          state={state}
          onRef={(el) => {
            searchEl = el;
          }}
        />
        <div class="launcher__sheet">
          <div class="launcher__split">
            <RecentPanel state={state} actions={actions} />
            <OpenPanel actions={actions} />
          </div>
        </div>
        <p class="launcher__nav">{t("launcher.nav")}</p>
      </div>
    </div>
  );
}
