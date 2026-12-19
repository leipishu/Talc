import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { workspaceKey, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconStar } from "./star";
import type { LauncherActions } from "./actions";
import { EmptyBody } from "./cards";
import { ago, docOf } from "./data";
import { RowActions } from "./rows";
import type { LauncherState } from "./state";

function ListRow(props: {
  entry: WorkspaceEntry;
  selected: boolean;
  state: LauncherState;
  actions: LauncherActions;
  onPreview: (entry: WorkspaceEntry) => void;
}) {
  const entry = () => props.entry;
  const select = () => {
    props.state.setSelected(workspaceKey(entry()));
    props.onPreview(entry());
  };
  return (
    <div
      class="ui-row wtb-item"
      classList={{ "is-sel": props.selected }}
      role="row"
      aria-selected={props.selected}
      tabIndex={0}
      title={entry().root}
      onClick={select}
      onFocus={select}
      onDblClick={() => props.actions.open(entry())}
    >
      <span data-main>
        <Dynamic component={MODES[entry().mode].icon} size={16} />
        <span data-text>
          <span data-name>
            <Show when={entry().pinned}>
              <IconStar size={11} />
            </Show>
            {entry().name}
          </span>
          <span data-path>{docOf(entry())}</span>
        </span>
      </span>
      <span data-kind>{MODES[entry().mode].label}</span>
      <span data-time>{ago(entry().lastUsed)}</span>
      <span data-acts>
        <RowActions
          entry={entry()}
          onPin={() => props.actions.pin(entry())}
          onRemove={() => props.actions.remove(entry())}
        />
      </span>
    </div>
  );
}

/** 主区工作区列表：安静的两行式行项目，选中沿用 .ui-row 的交互规则。 */
export function WorkspaceTable(props: {
  state: LauncherState;
  actions: LauncherActions;
  onPreview: (entry: WorkspaceEntry) => void;
}) {
  const selected = (entry: WorkspaceEntry) => props.state.selected() === workspaceKey(entry);
  const rows = () => props.state.order();
  return (
    <Show
      when={rows().length > 0}
      fallback={
        <div class="wtb-empty">
          <EmptyBody state={props.state} />
        </div>
      }
    >
      <section class="wtb-list" aria-label={t("launcher.workbench.recent")}>
        <header class="wtb-section">
          <h2>{t("launcher.workbench.recent")}</h2>
          <span>{rows().length}</span>
        </header>
        <div class="wtb-cols" aria-hidden="true">
          <span>{t("launcher.workbench.name")}</span>
          <span>{t("launcher.workbench.kind")}</span>
          <span>{t("launcher.workbench.modified")}</span>
          <span />
        </div>
        <div role="rowgroup">
          <For each={rows()}>
            {(entry) => (
              <ListRow
                entry={entry}
                selected={selected(entry)}
                state={props.state}
                actions={props.actions}
                onPreview={props.onPreview}
              />
            )}
          </For>
        </div>
      </section>
    </Show>
  );
}
