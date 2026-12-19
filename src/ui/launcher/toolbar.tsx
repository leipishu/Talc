import { Show, createSignal } from "solid-js";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { IconCheck, IconChevron, IconPen, IconPlus, IconRefresh, IconSearch } from "../icons";
import { Button } from "../kit/core/Button";
import { IconButton } from "../kit/core/IconButton";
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
  onRef: (el: HTMLInputElement) => void;
}

function filterLabel(filter: Filter): string {
  if (filter === "all") return t("launcher.workbench.all");
  if (filter === "pinned") return t("launcher.workbench.favorites");
  if (filter === "writing") return t("launcher.workbench.writing");
  return MODES[filter].label;
}

function NavHistory(props: { filter: Filter }) {
  return (
    <nav aria-label={t("launcher.workbench.workspace")}>
      <IconButton size="sm" label={t("launcher.workbench.back")} disabled>
        <IconChevron size={12} />
      </IconButton>
      <IconButton size="sm" label={t("launcher.workbench.forward")} disabled>
        <IconChevron size={12} />
      </IconButton>
      <span class="crumb" data-crumbs>
        <span>{t("launcher.workbench.workspace")}</span>
        <IconChevron size={10} />
        <b>{filterLabel(props.filter)}</b>
      </span>
    </nav>
  );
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

function ToolbarActions(props: ToolbarProps & { onAddWidget: () => void }) {
  const layoutView = () =>
    props.view === "cards" && props.tableMode === "grid" && props.state.filter() !== "writing";
  const options = () => [
    { id: "grid" as const, label: t("launcher.workbench.grid") },
    { id: "list" as const, label: t("launcher.workbench.list") },
  ];
  return (
    <div data-actions>
      <Segmented
        size="sm"
        label={t("launcher.workbench.view")}
        value={props.tableMode}
        options={options()}
        onPick={props.onTableMode}
      />
      <Show when={layoutView()}>
        <EditActions
          editing={props.state.editing()}
          onEdit={props.onEdit}
          onAddWidget={props.onAddWidget}
          onReset={props.onReset}
        />
      </Show>
    </div>
  );
}

/** 工具栏：面包屑与搜索常驻；视图切换改写 tableMode，布局动作只在网格编辑态出现。 */
export function Toolbar(props: ToolbarProps) {
  const [adding, setAdding] = createSignal(false);
  const close = () => setAdding(false);
  return (
    <>
      <div class="titlebar wtb-toolbar">
        <NavHistory filter={props.state.filter()} />
        <label class="wtb-search">
          <IconSearch size={13} />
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
        <ToolbarActions {...props} onAddWidget={() => setAdding(true)} />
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
