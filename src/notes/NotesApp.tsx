import { Match, Show, Switch, createEffect, on, onMount } from "solid-js";
import { setAssetRoot } from "../editor/assets";
import { Aside } from "./aside/Aside";
import { BookmarksPane } from "./bookmarks/BookmarksPane";
import { FileExplorer } from "./explorer/FileExplorer";
import { TrashPanel } from "./explorer/TrashPanel";
import { GraphView } from "./graph/GraphView";
import { graphOpen } from "./graph/store";
import { closeIndex, openIndex, useIndexEvents } from "./index/state";
import { useNotesKeys } from "./keys";
import { PaneGrid } from "./layout/PaneGrid";
import { useNotesLifecycle } from "./lifecycle";
import { Palette } from "./palette/Palette";
import { SearchView } from "./search/SearchView";
import { DailySetupDialog } from "./daily/DailySetupDialog";
import { dailySetupOffset } from "./daily/setup";
import { SnapshotsDialog } from "./snapshots/SnapshotsDialog";
import { closeSnapshots, snapshotPath } from "./snapshots/store";
import { NewNoteDialog } from "./templates/NewNoteDialog";
import { ConceptHints } from "./onboarding/ConceptHints";
import { Tour } from "./onboarding/Tour";
import { startTour, tourDone, tourStep } from "./onboarding/tourStore";
import { HelpPanel } from "./help/HelpPanel";
import { closeNewNote, newNoteRequest } from "./templates/store";
import { Ribbon } from "./shell/Ribbon";
import { StatusBar } from "./shell/StatusBar";
import { TopBar } from "./shell/TopBar";
import { Welcome } from "./shell/Welcome";
import { TagsPane } from "./tags/TagsPane";
import { workspace } from "./store/workspace";
import { measure } from "../perf/marks";
import "./styles/notes.css";

function SidePanel() {
  const view = () => workspace.left.view;

  // 宽度写成自定义属性：收起时用负 margin 把它推出可视区，负值与真实宽度
  // 必须同源，否则会剩一条缝（与博客侧栏同一套做法，见 styles/motion.css）。
  return (
    <aside
      class="nside nside--left"
      data-tour="side"
      style={{ width: `${workspace.left.width}px`, "--n-side-w": `${workspace.left.width}px` }}
    >
      <Switch fallback={<FileExplorer />}>
        <Match when={view() === "trash"}>
          <TrashPanel />
        </Match>
        <Match when={view() === "search"}>
          <SearchView />
        </Match>
        <Match when={view() === "tags"}>
          <TagsPane />
        </Match>
        <Match when={view() === "bookmarks"}>
          <BookmarksPane />
        </Match>
      </Switch>
    </aside>
  );
}

/** 第一次进库自动走一遍功能导览：导览讲的是界面，没有库就没有界面可讲。 */
function useFirstRunTour(): void {
  createEffect(
    on(
      () => workspace.vault,
      (root) => {
        if (root && !tourDone() && tourStep() === null) startTour();
      },
    ),
  );
}

/** 笔记模式的根。与博客模式不共享外壳：顶栏、活动条、状态栏都在这里装配。
 *
 *  路由在 `App.tsx` 处就分叉，所以这里拿不到 `ModeProvider`，也不应该拿到——
 *  笔记的会话、面板、快捷键全部自成一套。 */
export function NotesApp() {
  useNotesKeys();
  useIndexEvents();
  useNotesLifecycle();
  useFirstRunTour();

  onMount(() => {
    measure("notes:mount", "notes:route");
  });

  // 图片相对路径按库根解析；换库时跟着换
  createEffect(() => setAssetRoot(workspace.vault));

  // 索引跟着库走：换库先关旧索引，再开新的。失败不影响正文读写。
  createEffect(
    on(
      () => workspace.vault,
      (root) => {
        if (root) void openIndex(root);
        else closeIndex();
      },
    ),
  );

  return (
    <div class="napp" data-app="notes">
      <TopBar />

      <Show when={workspace.vault} fallback={<Welcome />}>
        <div class="napp__body" classList={{ "side-off": !workspace.left.open }}>
          <Ribbon />
          <SidePanel />
          <main class="nmain" data-tour="editor">
            <PaneGrid />
            {/* 图谱铺在编辑区之上：切回编辑只要关掉它，标签与光标都还在 */}
            <Show when={graphOpen()}>
              <GraphView />
            </Show>
          </main>
          <Show when={workspace.right.open}>
            <Aside />
          </Show>
        </div>
        <Show when={workspace.statusBar}>
          <StatusBar />
        </Show>
      </Show>

      <Palette />
      <HelpPanel />
      <ConceptHints />
      <Tour />

      <Show when={snapshotPath()}>
        {(path) => <SnapshotsDialog path={path()} onClose={closeSnapshots} />}
      </Show>

      <Show when={newNoteRequest()}>
        {(request) => <NewNoteDialog dir={request().dir} onClose={closeNewNote} />}
      </Show>

      <Show when={dailySetupOffset() !== null}>
        <DailySetupDialog />
      </Show>
    </div>
  );
}
