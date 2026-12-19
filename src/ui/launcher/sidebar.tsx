import { For, Show } from "solid-js";
import { MODES } from "../../app/modes/registry";
import { MODE_IDS } from "../../app/modes/types";
import { workspaceKey, workspaces, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import type { LauncherActions } from "./actions";
import { compareEntries } from "./data";
import { RowActions } from "./rows";
import type { LauncherState } from "./state";

function SideRow(props: { entry: WorkspaceEntry; selected: boolean; actions: LauncherActions }) {
  const entry = () => props.entry;
  return (
    <div
      class="ui-row"
      classList={{ "is-sel": props.selected }}
      role="button"
      tabIndex={0}
      aria-pressed={props.selected}
      title={`${entry().name} — ${entry().root}`}
      onClick={() => props.actions.open(entry())}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          props.actions.open(entry());
        }
      }}
    >
      <i class="wtb-mark" data-mode={entry().mode} data-dot />
      <span data-name>{entry().name}</span>
      <RowActions
        entry={entry()}
        onPin={() => props.actions.pin(entry())}
        onRemove={() => props.actions.remove(entry())}
      />
    </div>
  );
}

function TypeRows(props: { state: LauncherState }) {
  return (
    <For each={MODE_IDS}>
      {(id) => (
        <button
          type="button"
          class="ui-hit"
          classList={{ "is-on": props.state.filter() === id }}
          aria-pressed={props.state.filter() === id}
          onClick={() => props.state.setFilter(id)}
        >
          <i class="wtb-mark" data-mode={id} data-dot />
          <span>{MODES[id].label}</span>
          <em>{props.state.counts()[id]}</em>
        </button>
      )}
    </For>
  );
}

/** 位置侧栏：收藏、当前列表、模式类型三组，只做导航与筛选，不复制数据。 */
export function Sidebar(props: { state: LauncherState; actions: LauncherActions }) {
  const pinned = () =>
    workspaces()
      .filter((entry) => entry.pinned)
      .sort(compareEntries);
  const selected = (entry: WorkspaceEntry) => props.state.selected() === workspaceKey(entry);
  return (
    <aside class="side wtb-side" aria-label={t("launcher.workbench.workspace")}>
      <section>
        <h2>{t("launcher.workbench.favorites")}</h2>
        <Show when={pinned().length > 0}>
          <For each={pinned()}>
            {(entry) => (
              <SideRow entry={entry} selected={selected(entry)} actions={props.actions} />
            )}
          </For>
        </Show>
      </section>
      <section>
        <h2>{t("launcher.workbench.workspace")}</h2>
        <For each={props.state.order()}>
          {(entry) => <SideRow entry={entry} selected={selected(entry)} actions={props.actions} />}
        </For>
      </section>
      <section>
        <h2>{t("launcher.workbench.type")}</h2>
        <TypeRows state={props.state} />
      </section>
    </aside>
  );
}
