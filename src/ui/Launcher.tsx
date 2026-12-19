import { Match, Switch, createEffect } from "solid-js";
import { workspaceKey } from "../app/workspaces";
import { ActivityBar } from "./launcher/activityBar";
import { createLauncherActions, type LauncherActions } from "./launcher/actions";
import { Hero } from "./launcher/hero";
import { HomeActions } from "./launcher/homeActions";
import { Journal } from "./launcher/journal";
import { useLauncherKeys } from "./launcher/keys";
import type { LauncherPage, LauncherState } from "./launcher/state";
import { createLauncherState } from "./launcher/state";
import { Statusbar } from "./launcher/statusbar";
import { Toolbar } from "./launcher/toolbar";
import { WorkspaceList } from "./launcher/workspaceList";
import { WorkspaceTable } from "./launcher/workspaceTable";
import { WorkspacesPage } from "./launcher/workspacesPage";

function HomePage(props: { state: LauncherState; actions: LauncherActions }) {
  const hero = () => (props.state.query().trim() ? null : props.state.latest());
  return (
    <div class="wtb-page">
      <Hero entry={hero()} actions={props.actions} />
      <HomeActions actions={props.actions} />
      <WorkspaceTable state={props.state} actions={props.actions} />
    </div>
  );
}

/** 工作区页的选中项跟着筛选/搜索走：当前项被过滤掉时自动落到第一条。 */
function useWorkspaceSelection(state: LauncherState) {
  const selectFirst = () => {
    const list = state.order();
    const selected = state.selected();
    if (selected && list.some((entry) => workspaceKey(entry) === selected)) return;
    const first = list[0];
    state.setSelected(first ? workspaceKey(first) : null);
  };
  createEffect(() => {
    if (state.page() === "workspaces") selectFirst();
  });
  return () => {
    if (state.page() === "workspaces") selectFirst();
  };
}

/** 启动台：共享外壳 + 主页 / 工作区（列表+详情）/ 写作记录三页。 */
export function Launcher() {
  const state = createLauncherState();
  const actions = createLauncherActions(state);
  let sideSearchEl: HTMLInputElement | undefined;
  let topSearchEl: HTMLInputElement | undefined;
  // 侧栏常驻挂载以复用笔记/博客同款的滑入动画；搜索框按当前页取，避免聚焦到隐藏的那一栏。
  useLauncherKeys(state, actions, () => {
    if (state.page() === "workspaces") return sideSearchEl;
    if (state.page() === "home") return topSearchEl;
    return undefined;
  });
  const ensureSelection = useWorkspaceSelection(state);

  const changePage = (page: LauncherPage) => {
    state.setPage(page);
    if (page !== "journal") ensureSelection();
  };

  return (
    <div class="ws wtb" classList={{ "side-off": state.page() !== "workspaces" }}>
      <ActivityBar page={state.page()} onPage={changePage} />
      <WorkspaceList
        state={state}
        actions={actions}
        onRef={(el) => {
          sideSearchEl = el;
        }}
      />
      <div class="ws__main">
        <Toolbar
          state={state}
          onRef={(el) => {
            topSearchEl = el;
          }}
        />
        <main class="wtb-main">
          <Switch>
            <Match when={state.page() === "home"}>
              <HomePage state={state} actions={actions} />
            </Match>
            <Match when={state.page() === "workspaces"}>
              <WorkspacesPage state={state} actions={actions} />
            </Match>
            <Match when={state.page() === "journal"}>
              <div class="wtb-page wtb-page--journal">
                <Journal />
              </div>
            </Match>
          </Switch>
        </main>
        <Statusbar state={state} />
      </div>
    </div>
  );
}
