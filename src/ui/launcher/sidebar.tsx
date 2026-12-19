import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { workspaceKey, workspaces, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconSearch } from "../icons";
import type { LauncherActions } from "./actions";
import { compareEntries } from "./data";
import { EmptyBody } from "./empty";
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

function SidebarSections(props: { state: LauncherState; actions: LauncherActions }) {
  const pinned = () =>
    workspaces()
      .filter((entry) => entry.pinned)
      .sort(compareEntries);
  const selected = (entry: WorkspaceEntry) => props.state.selected() === workspaceKey(entry);
  const select = (entry: WorkspaceEntry) => props.state.setSelected(workspaceKey(entry));
  return (
    <div class="wtb-scroll">
      <Show when={pinned().length > 0}>
        <section>
          <h2>{t("launcher.workbench.favorites")}</h2>
          <For each={pinned()}>
            {(entry) => (
              <SideRow
                entry={entry}
                selected={selected(entry)}
                actions={props.actions}
                onSelect={select}
              />
            )}
          </For>
        </section>
      </Show>
      <Show when={props.state.filter() !== "writing"}>
        <section>
          <h2>{t("launcher.workbench.recent")}</h2>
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
                  selected={selected(entry)}
                  actions={props.actions}
                  onSelect={select}
                />
              )}
            </For>
          </Show>
        </section>
      </Show>
    </div>
  );
}

/** 位置侧栏：搜索常驻顶部，下面按收藏、最近使用、类型分组；行沿用 .ui-row 的交互契约。 */
export function Sidebar(props: {
  state: LauncherState;
  actions: LauncherActions;
  onRef: (el: HTMLInputElement) => void;
}) {
  return (
    <aside class="side wtb-side" aria-label={t("launcher.workbench.all")}>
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
            props.state.setSelected(null);
          }}
        />
      </label>
      <SidebarSections state={props.state} actions={props.actions} />
    </aside>
  );
}
