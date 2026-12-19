import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { workspaceKey, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconSearch } from "../icons";
import type { LauncherActions } from "./actions";
import { EmptyBody } from "./empty";
import { FilterBar } from "./filter";
import { RowActions } from "./rows";
import type { LauncherState } from "./state";

function SideRow(props: {
  entry: WorkspaceEntry;
  selected: boolean;
  actions: LauncherActions;
  onSelect: (entry: WorkspaceEntry) => void;
}) {
  const entry = () => props.entry;
  return (
    <div
      class="ui-row wtb-row"
      classList={{ "is-sel": props.selected }}
      role="button"
      tabIndex={0}
      aria-pressed={props.selected}
      title={entry().root}
      onClick={() => props.onSelect(entry())}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          props.onSelect(entry());
        }
      }}
    >
      <Dynamic component={MODES[entry().mode].icon} size={15} />
      <span data-name>{entry().name}</span>
      <RowActions
        entry={entry()}
        onPin={() => props.actions.pin(entry())}
        onRemove={() => props.actions.remove(entry())}
      />
    </div>
  );
}

/** 工作区页左栏：搜索 + 筛选 + 工作区列表；点行只切换右侧详情。 */
export function WorkspaceList(props: {
  state: LauncherState;
  actions: LauncherActions;
  onRef: (el: HTMLInputElement) => void;
}) {
  const select = (entry: WorkspaceEntry) => props.state.setSelected(workspaceKey(entry));
  return (
    <aside class="side wtb-side" aria-label={t("launcher.page.workspaces")}>
      <label class="wtb-search">
        <IconSearch size={14} />
        <input
          ref={(el) => props.onRef(el)}
          class="ui-input is-sm"
          type="text"
          aria-label={t("launcher.search")}
          placeholder={t("launcher.search")}
          value={props.state.query()}
          spellcheck={false}
          onInput={(event) => {
            props.state.setQuery(event.currentTarget.value);
          }}
        />
      </label>
      <FilterBar
        value={props.state.filter()}
        counts={props.state.counts()}
        onPick={props.state.setFilter}
      />
      <div class="wtb-scroll">
        <Show
          when={props.state.order().length > 0}
          fallback={
            <div class="wtb-empty">
              <EmptyBody state={props.state} />
            </div>
          }
        >
          <For each={props.state.order()}>
            {(entry) => (
              <SideRow
                entry={entry}
                selected={props.state.selected() === workspaceKey(entry)}
                actions={props.actions}
                onSelect={select}
              />
            )}
          </For>
        </Show>
      </div>
    </aside>
  );
}
