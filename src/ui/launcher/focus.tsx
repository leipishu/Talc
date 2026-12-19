import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { IconPen, IconPlus } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf, today } from "./data";
import type { LauncherState } from "./state";

/** 专注视图：收起侧栏与主区导航，只留继续写与新建，像一张安静的扉页。 */
export function Focus(props: { state: LauncherState; actions: LauncherActions }) {
  const last = () => props.state.latest();
  return (
    <main class="wtb-focus">
      <div class="wtb-focus__inner">
        <p class="wtb-eyebrow">
          {t("launcher.resume")} <span aria-hidden="true">·</span> {today()}
        </p>
        <Show when={last()} fallback={<p class="wtb-empty-line">{t("launcher.noRecent")}</p>}>
          {(entry) => (
            <section class="wtb-focus__lead">
              <p class="wtb-label">
                <Dynamic component={MODES[entry().mode].icon} size={14} />
                {MODES[entry().mode].label}
                <span aria-hidden="true">·</span>
                {ago(entry().lastUsed)}
              </p>
              <h1>{entry().name}</h1>
              <p class="wtb-focus__doc">{docOf(entry())}</p>
              <Button
                size="lg"
                tone="accent"
                appearance="solid"
                icon={<IconPen size={14} />}
                onClick={() => props.actions.open(entry())}
              >
                {t("launcher.resume")}
              </Button>
            </section>
          )}
        </Show>
        <div class="wtb-focus__new">
          <Button appearance="ghost" icon={<IconPlus size={13} />} onClick={props.actions.newBlank}>
            {t("launcher.newDoc")}
          </Button>
          <p>{t("launcher.quickBody")}</p>
        </div>
      </div>
    </main>
  );
}
