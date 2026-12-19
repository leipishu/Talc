import { Match, Show, Switch, createEffect } from "solid-js";
import { workspaceKey, workspaces, type WorkspaceEntry } from "../app/workspaces";
import { t } from "../i18n";
import { ActivityBar } from "./launcher/activityBar";
import { createLauncherActions, type LauncherActions } from "./launcher/actions";
import { Board, useBoardLayout } from "./launcher/board";
import { CalendarBody } from "./launcher/calendar";
import type { Filter } from "./launcher/data";
import { WorkspaceDetail } from "./launcher/detail";
import { Focus } from "./launcher/focus";
import { Hero } from "./launcher/hero";
import { useLauncherKeys } from "./launcher/keys";
import { Sidebar } from "./launcher/sidebar";
import { createLauncherState, type LauncherState, type LauncherView } from "./launcher/state";
import { Statusbar } from "./launcher/statusbar";
import { Toolbar } from "./launcher/toolbar";
import { WorkspaceTable } from "./launcher/workspaceTable";

function Journal() {
  return (
    <section class="wtb-journal" aria-label={t("launcher.workbench.writing")}>
      <CalendarBody />
    </section>
  );
}

function MainView(props: {
  state: LauncherState;
  actions: LauncherActions;
  board: ReturnType<typeof useBoardLayout>;
}) {
  const selected = () =>
    workspaces().find((entry: WorkspaceEntry) => workspaceKey(entry) === props.state.selected());
  const list = () => (
    <div class="wtb-page">
      <Hero
        entry={props.state.showLatest() ? props.state.latest() : null}
        actions={props.actions}
      />
      <WorkspaceTable
        state={props.state}
        actions={props.actions}
        onPreview={(entry) => props.state.setSelected(workspaceKey(entry))}
      />
    </div>
  );
  const board = () => (
    <div class="wtb-page wtb-page--board">
      <Board
        state={props.state}
        actions={props.actions}
        board={props.board}
        editing={props.state.editing()}
      />
    </div>
  );
  return (
    <Switch fallback={list()}>
      <Match when={selected()}>
        {(entry) => (
          <div class="wtb-page">
            <WorkspaceDetail
              entry={entry()}
              actions={props.actions}
              onBack={() => props.state.setSelected(null)}
            />
          </div>
        )}
      </Match>
      <Match when={props.state.filter() === "writing"}>
        <Journal />
      </Match>
      <Match when={props.state.tableMode() === "grid"}>{board()}</Match>
    </Switch>
  );
}

function viewHandlers(state: LauncherState) {
  const changeView = (view: LauncherView) => {
    state.setEditing(false);
    state.setView(view);
  };
  const changeFilter = (filter: Filter) => {
    if (state.view() === "minimal") state.setView("cards");
    if (filter === "writing") state.setEditing(false);
    state.setSelected(null);
    state.setFilter(filter);
  };
  const changeTable = (mode: "grid" | "list") => {
    if (mode === "list") state.setEditing(false);
    state.setSelected(null);
    state.setTable(mode);
  };
  return { changeView, changeFilter, changeTable };
}

/** 启动台：沿用博客/笔记的共享顶栏、Rail 与侧栏骨架；主区显示概览、工作区详情或模块。 */
export function Launcher() {
  const state = createLauncherState();
  const actions = createLauncherActions(state);
  const board = useBoardLayout();
  let searchEl: HTMLInputElement | undefined;
  useLauncherKeys(state, actions, () => searchEl);
  const { changeView, changeFilter, changeTable } = viewHandlers(state);

  createEffect(() => {
    if (state.view() === "minimal" && state.query().trim()) state.setView("cards");
  });

  return (
    <div class="ws wtb" data-view={state.view()}>
      <ActivityBar
        filter={state.filter()}
        onFilter={changeFilter}
        view={state.view()}
        onView={changeView}
      />
      <Show when={state.view() === "cards"} fallback={<Focus state={state} actions={actions} />}>
        <Sidebar
          state={state}
          actions={actions}
          onFilter={changeFilter}
          onRef={(el) => {
            searchEl = el;
          }}
        />
        <div class="ws__main">
          <Toolbar
            state={state}
            actions={actions}
            board={board}
            view={state.view()}
            tableMode={state.tableMode()}
            onTableMode={changeTable}
            onEdit={state.setEditing}
            onAdd={board.add}
            onReset={() => {
              board.reset();
              state.clearFilters();
            }}
          />
          <main class="wtb-main">
            <MainView state={state} actions={actions} board={board} />
          </main>
          <Statusbar state={state} />
        </div>
      </Show>
    </div>
  );
}
