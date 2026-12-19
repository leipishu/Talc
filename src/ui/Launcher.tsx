import { Show, createEffect } from "solid-js";
import { workspaceKey, workspaces } from "../app/workspaces";
import { ActivityBar } from "./launcher/activityBar";
import { createLauncherActions, type LauncherActions } from "./launcher/actions";
import type { Filter } from "./launcher/data";
import { WorkspaceDetail } from "./launcher/detail";
import { Focus } from "./launcher/focus";
import { Hero } from "./launcher/hero";
import { Journal } from "./launcher/journal";
import { useLauncherKeys } from "./launcher/keys";
import { Sidebar } from "./launcher/sidebar";
import { createLauncherState, type LauncherState, type LauncherView } from "./launcher/state";
import { Statusbar } from "./launcher/statusbar";
import { Toolbar } from "./launcher/toolbar";
import { WorkspaceTable } from "./launcher/workspaceTable";

function MainView(props: { state: LauncherState; actions: LauncherActions }) {
  const selected = () =>
    workspaces().find((entry) => workspaceKey(entry) === props.state.selected());
  const overview = () => (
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
  return (
    <Show
      when={selected()}
      fallback={
        <Show when={props.state.filter() === "writing"} fallback={overview()}>
          <div class="wtb-page wtb-page--journal">
            <Journal />
          </div>
        </Show>
      }
    >
      {(entry) => (
        <div class="wtb-page">
          <WorkspaceDetail
            entry={entry()}
            actions={props.actions}
            onBack={() => props.state.setSelected(null)}
          />
        </div>
      )}
    </Show>
  );
}

function viewHandlers(state: LauncherState) {
  const changeView = (view: LauncherView) => state.setView(view);
  const changeFilter = (filter: Filter) => {
    if (state.view() === "minimal") state.setView("cards");
    state.setSelected(null);
    state.setFilter(filter);
  };
  return { changeView, changeFilter };
}

/** 工作台：共享外壳 + 左对齐概览列表；按模式进入工作区详情，写作记录独立成页。 */
export function Launcher() {
  const state = createLauncherState();
  const actions = createLauncherActions(state);
  let searchEl: HTMLInputElement | undefined;
  useLauncherKeys(state, actions, () => searchEl);
  const { changeView, changeFilter } = viewHandlers(state);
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
          onRef={(el) => {
            searchEl = el;
          }}
        />
        <div class="ws__main">
          <Toolbar state={state} />
          <main class="wtb-main">
            <MainView state={state} actions={actions} />
          </main>
          <Statusbar state={state} />
        </div>
      </Show>
    </div>
  );
}
