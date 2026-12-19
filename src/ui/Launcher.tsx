import { Match, Show, Switch, createEffect } from "solid-js";
import { workspaceKey, type WorkspaceEntry } from "../app/workspaces";
import { t } from "../i18n";
import { ActivityBar } from "./launcher/activityBar";
import { createLauncherActions, type LauncherActions } from "./launcher/actions";
import { Board, useBoardLayout } from "./launcher/board";
import { CalendarBody } from "./launcher/calendar";
import type { Filter } from "./launcher/data";
import { Focus } from "./launcher/focus";
import { Hero } from "./launcher/hero";
import { useLauncherKeys } from "./launcher/keys";
import { Preview } from "./launcher/preview";
import { Sidebar } from "./launcher/sidebar";
import { createLauncherState, type LauncherState, type LauncherView } from "./launcher/state";
import { Statusbar } from "./launcher/statusbar";
import { Titlebar } from "./launcher/titlebar";
import { Toolbar } from "./launcher/toolbar";
import { WorkspaceTable } from "./launcher/workspaceTable";

function Journal() {
  return (
    <section class="wcard wtb-journal" aria-label={t("launcher.workbench.writing")}>
      <div class="wcard__body">
        <CalendarBody />
      </div>
    </section>
  );
}

function WorkbenchBody(props: {
  state: LauncherState;
  actions: LauncherActions;
  board: ReturnType<typeof useBoardLayout>;
  onFilter: (filter: Filter) => void;
  onView: (view: LauncherView) => void;
}) {
  const previewEntry = () =>
    props.state.order().find((entry) => workspaceKey(entry) === props.state.selected()) ??
    props.state.order()[0] ??
    props.state.latest();
  return (
    <div data-body>
      <ActivityBar
        filter={props.state.filter()}
        counts={props.state.counts()}
        onFilter={props.onFilter}
        view={props.state.view()}
        onView={props.onView}
      />
      <Show
        when={props.state.view() === "cards"}
        fallback={<Focus state={props.state} actions={props.actions} />}
      >
        <Sidebar state={props.state} actions={props.actions} />
        <main>
          <Show
            when={props.state.filter() === "writing"}
            fallback={
              <MainView
                state={props.state}
                actions={props.actions}
                board={props.board}
                onPreview={(entry) => props.state.setSelected(workspaceKey(entry))}
              />
            }
          >
            <Journal />
          </Show>
        </main>
        <Preview entry={previewEntry()} actions={props.actions} />
      </Show>
    </div>
  );
}

/** 启动台：窗口栏、工具栏、活动栏、侧栏、双视图主区、预览与状态栏。
 *  网格仍由 Board 原样承担可拖拽布局；列表是同一份 order() 的紧凑读法。 */
export function Launcher() {
  const state = createLauncherState();
  const actions = createLauncherActions(state);
  const board = useBoardLayout();
  let searchEl: HTMLInputElement | undefined;
  useLauncherKeys(state, actions, () => searchEl);

  const focusSearch = () => searchEl?.focus();
  const title = () =>
    `Talc — ${state.view() === "minimal" ? t("launcher.minimal") : t("launcher.cards")}`;
  const changeView = (view: LauncherView) => {
    state.setEditing(false);
    state.setView(view);
  };
  const changeFilter = (filter: Filter) => {
    if (state.view() === "minimal") state.setView("cards");
    if (filter === "writing") state.setEditing(false);
    state.setFilter(filter);
  };
  createEffect(() => {
    if (state.view() === "minimal" && state.query().trim()) state.setView("cards");
  });

  return (
    <div class="launcher wtb">
      <Titlebar title={title()} onSearch={focusSearch} />
      <Toolbar
        state={state}
        actions={actions}
        board={board}
        view={state.view()}
        tableMode={state.tableMode()}
        onTableMode={(next) => {
          if (next === "list") state.setEditing(false);
          state.setTable(next);
        }}
        onEdit={state.setEditing}
        onAdd={board.add}
        onReset={() => {
          board.reset();
          state.clearFilters();
        }}
        onRef={(el) => {
          searchEl = el;
        }}
      />
      <WorkbenchBody
        state={state}
        actions={actions}
        board={board}
        onFilter={changeFilter}
        onView={changeView}
      />
      <Show when={state.view() === "cards"}>
        <Statusbar state={state} />
      </Show>
    </div>
  );
}

function MainView(props: {
  state: LauncherState;
  actions: LauncherActions;
  board: ReturnType<typeof useBoardLayout>;
  onPreview: (entry: WorkspaceEntry) => void;
}) {
  const grid = () => (
    <Board
      state={props.state}
      actions={props.actions}
      board={props.board}
      editing={props.state.editing()}
    />
  );
  return (
    <Switch fallback={grid()}>
      <Match when={props.state.tableMode() === "list"}>
        <Hero
          entry={props.state.showLatest() ? props.state.latest() : null}
          actions={props.actions}
        />
        <WorkspaceTable state={props.state} actions={props.actions} onPreview={props.onPreview} />
      </Match>
    </Switch>
  );
}
