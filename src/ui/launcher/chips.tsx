import { For } from "solid-js";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { FILTERS } from "./data";
import type { LauncherState } from "./state";

/** 三个模式加「全部」的筛选。卡片与列表共用，计数直接读状态。 */
export function FilterChips(props: { state: LauncherState }) {
  const state = props.state;
  return (
    <div class="launcher__chips">
      <For each={FILTERS}>
        {(id) => (
          <button
            class="launcher__chip"
            classList={{ "is-on": state.filter() === id }}
            onClick={() => {
              state.setFilter(id);
              state.setSelected(null);
            }}
          >
            {id === "all" ? t("launcher.all") : MODES[id].label}
            <em>{state.counts()[id]}</em>
          </button>
        )}
      </For>
    </div>
  );
}
