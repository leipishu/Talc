import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { IconPen, IconPlus } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf, today } from "./data";
import type { LauncherState } from "./state";

/** 专注视图：收起侧栏、预览与状态栏，只保留继续写和新建两个入口。 */
export function Focus(props: { state: LauncherState; actions: LauncherActions }) {
  const last = () => props.state.latest();
  return (
    <main class="wtb-focus">
      <p class="empty__text">
        {t("launcher.resume")} <span aria-hidden="true">·</span> {today()}
      </p>
      <Show when={last()} fallback={<p class="empty__text">{t("launcher.noRecent")}</p>}>
        {(entry) => (
          <section class="wcard" data-kind="continue" data-mode={entry().mode}>
            <div class="wcard__body">
              <div class="wcard__top">
                <span class="wcard__mode">
                  <Dynamic component={MODES[entry().mode].icon} size={13} />
                  {MODES[entry().mode].label}
                </span>
                <span class="wcard__time">{ago(entry().lastUsed)}</span>
              </div>
              <div class="wcard__name wcard__name--lg">{entry().name}</div>
              <div class="wcard__path">{docOf(entry())}</div>
              <div class="wcard__foot">
                <Button
                  tone="accent"
                  appearance="solid"
                  icon={<IconPen size={13} />}
                  onClick={() => props.actions.open(entry())}
                >
                  {t("launcher.resume")}
                </Button>
              </div>
            </div>
          </section>
        )}
      </Show>
      <Button appearance="ghost" icon={<IconPlus size={13} />} onClick={props.actions.newBlank}>
        {t("launcher.newDoc")}
      </Button>
      <p class="empty__text">{t("launcher.quickBody")}</p>
    </main>
  );
}
