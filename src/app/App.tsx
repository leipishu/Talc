import { Show, createEffect, on, untrack } from "solid-js";
import { Dynamic } from "solid-js/web";
import { TitleBar } from "../ui/shell/TitleBar";
import { extEdit } from "../ui/ext/store";
import { Async } from "./async";
import { shellReady } from "./boot";
import { chunk } from "./chunks";
import { blogOpen } from "./create";
import { closeRequest } from "./closeAsk";
import { collapseImmersiveSidebar, exitImmersive, immersive } from "./immersive";
import { imageRequest } from "./imageDialog";
import { currentMode, route } from "./modes/state";
import { ModeProvider } from "./modes/context";
import { MODES } from "./modes/registry";
import { applyTheme, settings, settingsOpen } from "./settings";
import { setToastAction, setToastText, theme, toastAction, toastText } from "./store";
import { mark } from "../perf/marks";

/** 笔记模式有自己的外壳，整块按需加载：博客用户永远不会下载它。
 *
 *  这里不用 `lazy` + `Suspense`：Suspense 的计数器会被子树里任何一次资源
 *  取数触发（切标签、点双链都会重取反链/大纲），一旦触发，整个 `napp`
 *  会被拆掉换成占位再重建——窗口闪一帧空白。`Async` 只在模块没到货时
 *  占位，模块到货后永久驻留。 */
const NotesApp = Async("chunk:notes-app", chunk.notesApp, () => (
  <div class="napp napp--boot" data-app="notes" />
));

/** 启动台是默认屏，但仍单独成块：并进启动包会让**每个模式**的静态闭包都背上
 *  它的十几个模块（笔记首屏的体积预算就是这么超的）。窗口露面由 `firstScreen()`
 *  卡住，chunk 到货并画进 DOM 之后才叫醒窗口，所以不会出现「空壳 → 卡片弹入」。 */
const Launcher = Async("chunk:launcher", chunk.launcher, () => <div class="launcher" />);

/** 设置中心目录大，整块按需加载：没打开过设置的会话不会下载它。 */
const SettingsDialog = Async("chunk:settings", chunk.settings, () => null);

/** 「新建」弹窗：点新建才加载。它带着站点脚手架的表单与 IPC。 */
const CreateDialog = Async("chunk:create", chunk.create, () => null);

/** 沉浸写作浮层：只在进入沉浸时按需加载，不占启动包与笔记首屏。 */
const ImmersiveChrome = Async("chunk:immersive-chrome", chunk.immersiveChrome);

/** 公式 / 图表 / 白板的可视化编辑器：点开某一块时才加载。 */
const ExtEditorHost = Async("chunk:ext-editor", chunk.extEditor);

/** 插入 / 修改图片的弹窗：点工具栏那个按钮时才加载。
 *  挂在根上而不是某个面板里——笔记模式有自己的外壳，共享外壳只覆盖另外两个模式。 */
const ImageDialog = Async("chunk:image", chunk.image, () => null);

/** 关闭脏标签前的确认框：只在真的点了关闭时才加载。 */
const CloseConfirmDialog = Async("chunk:closeConfirm", chunk.closeConfirm, () => null);

/** 首帧之后才挂的外壳运行时（快捷键、生命周期、右键菜单、tooltip）。
 *  它带着 `modes/store` 整条链，挡在启动图之外能省二十来个模块。 */
const ShellRuntime = Async("chunk:shell-runtime", chunk.shellRuntime);

/** 博客 / 简单 / 启动台共用的外壳。笔记模式不走这里。 */
function SharedShell() {
  const def = () => {
    const id = currentMode();
    return id ? MODES[id] : null;
  };

  return (
    <Show
      keyed
      when={def()}
      fallback={
        <>
          <TitleBar />
          <Launcher />
        </>
      }
    >
      {(mode) => (
        <ModeProvider def={mode}>
          <TitleBar />
          <Dynamic component={mode.Workspace} />
        </ModeProvider>
      )}
    </Show>
  );
}

function Toast() {
  return (
    <div class="toast" classList={{ "is-on": toastText() !== "" }}>
      {toastText()}
      <Show when={toastAction()}>
        {(action) => (
          <button
            type="button"
            class="ui-hit"
            style={{
              "margin-left": "10px",
              background: "transparent",
              border: "none",
              color: "var(--accent)",
              cursor: "pointer",
              "font-size": "inherit",
              padding: "0",
            }}
            onClick={() => {
              action().run();
              setToastText("");
              setToastAction(null);
            }}
          >
            {action().label}
          </button>
        )}
      </Show>
    </div>
  );
}

export function App() {
  createEffect(() => {
    applyTheme(theme());
  });

  // 沉浸写作：进入或切换模式时把侧栏收起成图标条；回到启动台则退出沉浸
  createEffect(() => {
    const next = route();
    if (!immersive()) return;
    if (next === "home") {
      untrack(exitImmersive);
      return;
    }
    // 收起侧栏会读写 workspace 状态：放进 untrack，避免用户点图标展开时又触发本 effect
    untrack(() => collapseImmersiveSidebar(next));
  });

  // 笔记入口到挂载之间的耗时：单独一块异步加载，值得和冷启动区分开
  createEffect(
    on(route, (next) => {
      if (next === "notes") mark("notes:route");
    }),
  );

  const keep = () => settings().immersive;

  return (
    <div
      class="app"
      classList={{
        "app--home": route() === "home",
        "app--notes": route() === "notes",
        "is-immersive": immersive(),
        "is-keep-top": keep().keepTopBar,
        "is-keep-side": keep().keepSidebar,
        "is-keep-status": keep().keepStatusBar,
        "is-keep-format": keep().keepFormatBar,
      }}
    >
      <Show when={immersive()}>
        <ImmersiveChrome />
      </Show>

      <Show when={route() === "notes"} fallback={<SharedShell />}>
        <NotesApp />
      </Show>

      <Show when={extEdit()}>
        <ExtEditorHost />
      </Show>
      <Show when={imageRequest()}>
        <ImageDialog />
      </Show>
      <Show when={closeRequest()}>
        <CloseConfirmDialog />
      </Show>
      <Show when={settingsOpen()}>
        <SettingsDialog />
      </Show>
      <Show when={blogOpen()}>
        <CreateDialog />
      </Show>
      <Show when={shellReady()}>
        <ShellRuntime />
      </Show>
      <Toast />
    </div>
  );
}
