import { Show } from "solid-js";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import type { LauncherActions } from "./actions";
import { ago, docOf } from "./data";
import type { LauncherState } from "./state";

/** 极简模式：只留「继续写」与「新建」两个入口，其余全部让位。 */
export function MinimalPanel(props: { state: LauncherState; actions: LauncherActions }) {
  const last = () => props.state.latest();
  return (
    <div class="minimal">
      <Show when={last()}>
        {(entry) => (
          <button
            class="minimal__card minimal__card--recent"
            onClick={() => props.actions.open(entry())}
          >
            <span class="minimal__spine" />
            <span class="minimal__label">{t("launcher.resume")}</span>
            <span class="minimal__name">{entry().name}</span>
            <span class="minimal__meta">
              {MODES[entry().mode].label} · {docOf(entry())}
            </span>
            <span class="minimal__time">{ago(entry().lastUsed)}</span>
          </button>
        )}
      </Show>
      <button class="minimal__card minimal__card--new" onClick={props.actions.newBlank}>
        <span class="minimal__label">{t("launcher.newDoc")}</span>
        <span class="minimal__name">{t("launcher.startWriting")}</span>
        <span class="minimal__meta">{t("launcher.quickBody")}</span>
      </button>
    </div>
  );
}
