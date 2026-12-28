import { Match, Show, Switch, createEffect, on, onCleanup, onMount } from "solid-js";
import { setAssetPrefixes, setAssetRoot } from "../editor/assets";
import { setImmersiveBridge } from "../app/immersiveBridge";
import type { ViewMode } from "../app/modes/types";
import { collectLeaves } from "../layout/layoutTree";
import { consumeNotesIntent } from "../app/store";
import { vault } from "../app/vault";
import { Async } from "../app/async";
import { chunk } from "../app/chunks";
import { FileExplorer } from "./explorer/FileExplorer";
import { graphOpen, openGraph } from "./graph/store";
import { closeIndex, openIndex, useIndexEvents } from "./index/state";
import { openPath } from "./links/open";
import { PaneGrid } from "./layout/PaneGrid";
import { useNotesLifecycle } from "./lifecycle";
import { paletteMode } from "./palette/store";
import { helpOpen } from "./help/store";
import { dailySetupOffset } from "./daily/setup";
import { closeSnapshots, snapshotPath } from "./snapshots/store";
import { ConceptHints } from "./onboarding/ConceptHints";
import { cancelVaultCreate, createRequested } from "./onboarding/store";
import { startTour, tourDone, tourStep } from "./onboarding/tourStore";
import { closeNewNote, newNoteRequest } from "./templates/store";
import { Ribbon } from "./shell/Ribbon";
import { StatusBar } from "./shell/StatusBar";
import { TopBar } from "./shell/TopBar";
import { setModeAll } from "./store/tabs";
import { setWorkspace, workspace } from "./store/workspace";
import { measure } from "../perf/marks";
// 笔记嵌入的宿主：模块加载即注册到 `app/embedHost`，编辑器与预览按需取。
// 放在外壳这一层，是因为它要用到库、索引与导航，而这些只属于笔记模式。
import "./embed/host";
import "./styles/notes.css";

// 笔记首屏只装外壳与编辑器骨架：侧栏各视图、弹窗、图谱、导览全部按需成块，
// 不进 NotesApp 的静态依赖闭包（预算门禁按静态 import 链计算首屏体积）。
const TrashPanel = Async("chunk:notesTrash", chunk.notesTrash);
const SearchView = Async("chunk:notesSearch", chunk.notesSearch);
const TagsPane = Async("chunk:notesTags", chunk.notesTags);
const BookmarksPane = Async("chunk:notesBookmarks", chunk.notesBookmarks);
const Aside = Async("chunk:notesAside", chunk.notesAside);
const GraphView = Async("chunk:notesGraph", chunk.notesGraph);
const Onboarding = Async("chunk:notesOnboarding", chunk.notesOnboarding);
const Welcome = Async("chunk:notesWelcome", chunk.notesWelcome);
const Tour = Async("chunk:notesTour", chunk.notesTour);
const Palette = Async("chunk:notesPalette", chunk.notesPalette);
const HelpPanel = Async("chunk:notesHelp", chunk.notesHelp);
const SnapshotsDialog = Async("chunk:notesSnapshots", chunk.notesSnapshots);
const NewNoteDialog = Async("chunk:notesNewNote", chunk.notesNewNote);
const DailySetupDialog = Async("chunk:notesDailySetup", chunk.notesDailySetup);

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
        // 建库向导开着的时候不引导：两套引导叠在一起，谁都看不清
        if (root && !createRequested() && !tourDone() && tourStep() === null) startTour();
      },
    ),
  );
}

/** 消费启动台交来的一次性意图：直接打开某篇笔记，或进入全局图谱。 */
function useNotesIntent(): void {
  createEffect(() => {
    const intent = consumeNotesIntent();
    if (!intent || !workspace.vault) return;
    if (intent.kind === "graph") openGraph(null);
    else void openPath(intent.path);
  });
}

/** 已经有一个库、又想再建一个：向导盖在原来的库上，取消能退回去。
 *  没有库时走 Welcome（首次进入的向导），此时没有可退的地方，不给取消。 */
function FirstScreen() {
  return (
    <Show when={createRequested()} fallback={<Welcome />}>
      <Onboarding
        onCancel={workspace.vault ? cancelVaultCreate : undefined}
        onDone={cancelVaultCreate}
      />
    </Show>
  );
}

/** 库已经打开时的整块工作区：活动条 + 侧栏 + 编辑区 + 右栏 + 状态栏。 */
function NotesShell() {
  return (
    <>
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
    </>
  );
}

/** 笔记模式的根。与博客模式不共享外壳：顶栏、活动条、状态栏都在这里装配。
 *
 *  路由在 `App.tsx` 处就分叉，所以这里拿不到 `ModeProvider`，也不应该拿到——
 *  笔记的会话、面板、快捷键全部自成一套。 */
/** 沉浸写作的窄桥：视图切换与侧栏收起都在笔记自己的 store 里完成。 */
function registerImmersiveBridge(): void {
  setImmersiveBridge({
    views: () =>
      collectLeaves(workspace.layout)
        .map((leaf) => (leaf.active ? workspace.tabs[leaf.active]?.mode : null))
        .filter((mode): mode is ViewMode => Boolean(mode)),
    pick: (view) => setModeAll(view),
    collapseSidebar: () => {
      const wasOpen = workspace.left.open;
      if (wasOpen) setWorkspace("left", "open", false);
      return wasOpen;
    },
    restoreSidebar: (open) => {
      if (workspace.left.open !== open) setWorkspace("left", "open", open);
    },
  });
}

export function NotesApp() {
  registerImmersiveBridge();
  useIndexEvents();
  useNotesLifecycle();
  useFirstRunTour();
  useNotesIntent();

  onMount(() => {
    measure("notes:mount", "notes:route");
  });

  // 快捷键处理器单独成块：笔记首屏不必为键盘表与录制状态买单
  onMount(() => {
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void import("./keys").then((module) => {
      if (cancelled) return;
      dispose = module.installNotesKeys();
    });
    onCleanup(() => {
      cancelled = true;
      dispose?.();
    });
  });

  // 图片相对路径按库根解析；换库时跟着换。站点静态目录也跟着画像换，
  // 笔记库通常没有站点，拿到的是空表。
  createEffect(() => setAssetRoot(workspace.vault));
  createEffect(() => setAssetPrefixes(vault()?.assets));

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

      <Show when={workspace.vault && !createRequested()} fallback={<FirstScreen />}>
        <NotesShell />
      </Show>

      <Show when={paletteMode() !== null}>
        <Palette />
      </Show>
      <Show when={helpOpen()}>
        <HelpPanel />
      </Show>
      <ConceptHints />
      <Show when={!createRequested() && tourStep() !== null}>
        <Tour />
      </Show>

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
