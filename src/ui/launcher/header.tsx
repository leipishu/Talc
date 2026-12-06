import { Show } from "solid-js";
import { t } from "../../i18n";
import { IconSearch } from "../icons";
import { greeting, today } from "./data";
import type { LauncherState } from "./state";

/** 标题行：问候与日期。极简模式只有这一行，卡片模式再加搜索。 */
export function Header(props: {
  state: LauncherState;
  minimal: boolean;
  onRef: (el: HTMLInputElement) => void;
}) {
  const state = props.state;
  return (
    <header class="launcher__hero">
      <div>
        <h1 class="launcher__greet">{greeting()}</h1>
        <p class="launcher__date">{today()}</p>
      </div>
      <Show when={!props.minimal}>
        <div class="launcher__tools">
          <label class="launcher__search">
            <IconSearch size={13} />
            <input
              ref={(el) => props.onRef(el)}
              type="text"
              placeholder={t("launcher.search")}
              value={state.query()}
              spellcheck={false}
              onInput={(event) => {
                state.setQuery(event.currentTarget.value);
                state.setSelected(null);
              }}
            />
          </label>
        </div>
      </Show>
    </header>
  );
}
