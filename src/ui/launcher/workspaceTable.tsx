import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { workspaceKey, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconStar } from "../icons";
import type { LauncherActions } from "./actions";
import { EmptyBody } from "./cards";
import { ago, docOf } from "./data";
import { RowActions } from "./rows";
import type { LauncherState } from "./state";

function TableRow(props: {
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
      class="ui-row"
      classList={{ "is-sel": props.selected }}
      role="row"
      aria-selected={props.selected}
      tabIndex={0}
      title={entry().root}
      onClick={select}
      onFocus={select}
      onDblClick={() => props.actions.open(entry())}
    >
      <span role="cell" data-main>
        <i class="wtb-mark" data-mode={entry().mode}>
          <Dynamic component={MODES[entry().mode].icon} size={14} />
        </i>
        <span class="wcard__body">
          <span class="wcard__name">
            <Show when={entry().pinned}>
              <IconStar size={11} />
            </Show>
            {entry().name}
          </span>
          <span class="wcard__path">{docOf(entry())}</span>
        </span>
      </span>
      <span role="cell" class="wcard__mode" data-kind>
        <i class="wtb-mark" data-mode={entry().mode} data-dot />
        {MODES[entry().mode].label}
      </span>
      <span role="cell" class="wcard__count" data-time>
        {ago(entry().lastUsed)}
      </span>
      <span role="cell" data-acts>
        <RowActions
          entry={entry()}
          onPin={() => props.actions.pin(entry())}
          onRemove={() => props.actions.remove(entry())}
        />
      </span>
    </div>
  );
}

/** 列表视图：文件管理器式的紧凑布局，数据只来自 state.order()，选中与预览共用主键。 */
export function WorkspaceTable(props: {
  state: LauncherState;
  actions: LauncherActions;
  onPreview: (entry: WorkspaceEntry) => void;
}) {
  const selected = (entry: WorkspaceEntry) => props.state.selected() === workspaceKey(entry);
  return (
    <section class="wcard wtb-table" role="table" aria-label={t("launcher.workbench.all")}>
      <div role="rowgroup">
        <div role="row">
          <span role="columnheader">{t("launcher.workbench.name")}</span>
          <span role="columnheader">{t("launcher.workbench.kind")}</span>
          <span role="columnheader">{t("launcher.workbench.modified")}</span>
          <span role="presentation" />
        </div>
      </div>
      <Show
        when={props.state.order().length > 0}
        fallback={
          <div class="empty__text" data-empty>
            <EmptyBody state={props.state} />
          </div>
        }
      >
        <div role="rowgroup">
          <For each={props.state.order()}>
            {(entry) => (
              <TableRow
                entry={entry}
                selected={selected(entry)}
                state={props.state}
                actions={props.actions}
                onPreview={props.onPreview}
              />
            )}
          </For>
        </div>
      </Show>
    </section>
  );
}
