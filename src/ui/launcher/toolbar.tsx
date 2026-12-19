import { Show } from "solid-js";
import { workspaceKey, workspaces } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconChevron, IconSearch } from "../icons";
import type { LauncherPage, LauncherState } from "./state";

function pageLabel(page: LauncherPage): string {
  if (page === "home") return t("launcher.page.home");
  if (page === "workspaces") return t("launcher.page.workspaces");
  return t("launcher.page.journal");
}

/** 主区顶条：页面位置 + 主页搜索框（工作区页的搜索在左栏）。 */
export function Toolbar(props: { state: LauncherState; onRef?: (el: HTMLInputElement) => void }) {
  const current = () => {
    const entry = workspaces().find((item) => workspaceKey(item) === props.state.selected());
    if (props.state.page() === "workspaces" && entry) return entry.name;
    return pageLabel(props.state.page());
  };
  return (
    <div class="wtb-top">
      <div class="wtb-crumb">
        <span>{t("launcher.cards")}</span>
        <IconChevron size={10} />
        <b>{current()}</b>
      </div>
      <Show when={props.state.page() === "home"}>
        <label class="wtb-search wtb-search--top">
          <IconSearch size={14} />
          <input
            ref={(el) => props.onRef?.(el)}
            class="ui-input is-sm"
            type="text"
            aria-label={t("launcher.search")}
            placeholder={t("launcher.search")}
            value={props.state.query()}
            spellcheck={false}
            onInput={(event) => {
              props.state.setQuery(event.currentTarget.value);
              props.state.setSelected(null);
            }}
          />
        </label>
      </Show>
    </div>
  );
}
