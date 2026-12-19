import { Show } from "solid-js";
import { t } from "../../i18n";
import type { LauncherState } from "./state";

/** 列表被搜索或筛选清空时的提示与复位入口。 */
export function EmptyBody(props: { state: LauncherState }) {
  const filtered = () => Boolean(props.state.query()) || props.state.filter() !== "all";
  return (
    <>
      <p class="wtb-empty__text">{filtered() ? t("launcher.empty") : t("launcher.emptyAll")}</p>
      <Show when={filtered()}>
        <button class="ui-hit wtb-empty__clear" onClick={props.state.clearFilters}>
          {t("launcher.clear")}
        </button>
      </Show>
    </>
  );
}
