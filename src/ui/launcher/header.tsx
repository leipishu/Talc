import { t } from "../../i18n";
import { IconGrid, IconList, IconSearch } from "../icons";
import { greeting, today } from "./data";
import type { LauncherState } from "./state";

/** 标题行：问候、日期、搜索，以及卡片 / 列表的切换。 */
export function Header(props: { state: LauncherState; onRef: (el: HTMLInputElement) => void }) {
  const state = props.state;
  return (
    <header class="launcher__hero">
      <div>
        <h1 class="launcher__greet">{greeting()}</h1>
        <p class="launcher__date">{today()}</p>
      </div>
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
        <div class="launcher__views" role="group" aria-label={t("launcher.view")}>
          <button
            classList={{ "is-on": state.view() === "cards" }}
            title={t("launcher.cards")}
            aria-pressed={state.view() === "cards"}
            onClick={() => state.setView("cards")}
          >
            <IconGrid size={14} />
          </button>
          <button
            classList={{ "is-on": state.view() === "list" }}
            title={t("launcher.list")}
            aria-pressed={state.view() === "list"}
            onClick={() => state.setView("list")}
          >
            <IconList size={14} />
          </button>
        </div>
      </div>
    </header>
  );
}
