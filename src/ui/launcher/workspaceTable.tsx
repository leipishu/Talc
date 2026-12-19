import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconPen } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf } from "./data";
import { EmptyBody } from "./empty";
import { RowActions } from "./rows";
import { IconStar } from "./star";
import type { LauncherState } from "./state";

function RowButtons(props: { entry: WorkspaceEntry; actions: LauncherActions }) {
  const entry = () => props.entry;
  return (
    <span data-acts>
      <Button
        size="sm"
        appearance="soft"
        icon={<IconPen size={12} />}
        onClick={(event) => {
          event.stopPropagation();
          props.actions.open(entry());
        }}
      >
        {t("launcher.resume")}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        onClick={(event) => {
          event.stopPropagation();
          props.actions.openDetail(entry());
        }}
      >
        {t("launcher.detail.view")}
      </Button>
      <RowActions
        entry={entry()}
        onPin={() => props.actions.pin(entry())}
        onRemove={() => props.actions.remove(entry())}
      />
    </span>
  );
}

function ListRow(props: { entry: WorkspaceEntry; actions: LauncherActions }) {
  const entry = () => props.entry;
  return (
    <div
      class="ui-row wtb-item"
      role="row"
      tabIndex={0}
      title={entry().root}
      onClick={() => props.actions.openDetail(entry())}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") {
          event.preventDefault();
          props.actions.openDetail(entry());
        }
      }}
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
      <RowButtons entry={entry()} actions={props.actions} />
    </div>
  );
}

/** 主页最近使用列表：每行都提供「继续写」与「详情」两个明确入口。 */
export function WorkspaceTable(props: { state: LauncherState; actions: LauncherActions }) {
  const rows = () => props.state.homeOrder();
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
          <For each={rows()}>{(entry) => <ListRow entry={entry} actions={props.actions} />}</For>
        </div>
      </section>
    </Show>
  );
}
