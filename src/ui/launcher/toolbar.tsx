import { Show, createSignal } from "solid-js";
import { MODES } from "../../app/modes/registry";
import { workspaceKey, workspaces } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconCheck, IconChevron, IconPen, IconPlus, IconRefresh } from "../icons";
import { Button } from "../kit/core/Button";
import { Segmented } from "../kit/core/Segmented";
import type { LauncherActions } from "./actions";
import { AddWidgets } from "./add-dialog";
import type { useBoardLayout } from "./board";
import type { Filter } from "./data";
import type { LauncherState, LauncherView, TableMode } from "./state";

export interface ToolbarProps {
  state: LauncherState;
  actions: LauncherActions;
  board: ReturnType<typeof useBoardLayout>;
  view: LauncherView;
  tableMode: TableMode;
  onTableMode: (mode: TableMode) => void;
  onEdit: (editing: boolean) => void;
  onAdd: (id: string) => void;
  onReset: () => void;
}

export function filterLabel(filter: Filter): string {
  if (filter === "all") return t("launcher.workbench.all");
  if (filter === "pinned") return t("launcher.workbench.favorites");
  if (filter === "writing") return t("launcher.workbench.writing");
  return MODES[filter].label;
}

function currentCrumb(state: LauncherState): string {
  const selected = workspaces().find((entry) => workspaceKey(entry) === state.selected());
  return selected?.name ?? filterLabel(state.filter());
}

function EditActions(props: {
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onAddWidget: () => void;
  onReset: () => void;
}) {
  return (
    <Show
      when={props.editing}
      fallback={
        <Button
          size="sm"
          appearance="ghost"
          icon={<IconPen size={12} />}
          onClick={() => props.onEdit(true)}
        >
          {t("launcher.edit")}
        </Button>
      }
    >
      <Button
        size="sm"
        appearance="ghost"
        icon={<IconPlus size={13} />}
        onClick={props.onAddWidget}
      >
        {t("launcher.addWidget")}
      </Button>
      <Button size="sm" appearance="ghost" icon={<IconRefresh size={12} />} onClick={props.onReset}>
        {t("launcher.resetLayout")}
      </Button>
      <Button
        size="sm"
        appearance="solid"
        tone="accent"
        icon={<IconCheck size={12} />}
        onClick={() => props.onEdit(false)}
      >
        {t("launcher.done")}
      </Button>
    </Show>
  );
}

/** 主区自己的顶条：与笔记/博客的标签条同一高度与表面，只放当前视图与布局动作。 */
export function Toolbar(props: ToolbarProps) {
  const [adding, setAdding] = createSignal(false);
  const close = () => setAdding(false);
  const layoutView = () =>
    props.view === "cards" && props.tableMode === "grid" && props.state.filter() !== "writing";
  const options = () => [
    { id: "list" as const, label: t("launcher.workbench.list") },
    { id: "grid" as const, label: t("launcher.workbench.grid") },
  ];
  return (
    <>
      <div class="wtb-top">
        <div class="wtb-crumb">
          <span>{t("launcher.cards")}</span>
          <IconChevron size={10} />
          <b>{currentCrumb(props.state)}</b>
        </div>
        <div data-actions>
          <Show when={props.state.filter() !== "writing"}>
            <Segmented
              size="sm"
              value={props.tableMode}
              options={options()}
              onPick={props.onTableMode}
            />
          </Show>
          <Show when={layoutView()}>
            <EditActions
              editing={props.state.editing()}
              onEdit={props.onEdit}
              onAddWidget={() => setAdding(true)}
              onReset={props.onReset}
            />
          </Show>
        </div>
      </div>
      <AddWidgets
        open={adding()}
        state={props.state}
        actions={props.actions}
        available={props.board.available()}
        onAdd={(id) => {
          props.onAdd(id);
          close();
        }}
        onClose={close}
      />
    </>
  );
}
