import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconPen } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf } from "./data";

/** 列表顶部的继续写：和网格里第一张卡同源，只在列表视图露面，避免一处重复。 */
export function Hero(props: { entry: WorkspaceEntry | null; actions: LauncherActions }) {
  return (
    <Show when={props.entry}>
      {(entry) => (
        <section class="wcard wtb-hero" data-kind="continue" data-mode={entry().mode}>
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
          </div>
          <Button
            tone="accent"
            appearance="solid"
            icon={<IconPen size={13} />}
            onClick={() => props.actions.open(entry())}
          >
            {t("launcher.resume")}
          </Button>
        </section>
      )}
    </Show>
  );
}
