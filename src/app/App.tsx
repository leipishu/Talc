import { Show, createEffect, on } from "solid-js";
import { Dynamic } from "solid-js/web";
import { CommandPalette } from "../ui/CommandPalette";
import { ContextMenu } from "../ui/shell/ContextMenu";
import { TitleBar } from "../ui/shell/TitleBar";
import { extEdit } from "../ui/ext/store";
import { TooltipLayer } from "../ui/shell/TooltipLayer";
import { Async } from "./async";
import { chunk } from "./chunks";
import { currentMode, route } from "./modes";
import { ModeProvider } from "./modes/context";
import { MODES } from "./modes/registry";
import { applyTheme, immersive, settingsOpen, toggleImmersive } from "./settings";
import { theme, toastText } from "./store";
import { useGlobalKeys } from "./useGlobalKeys";
import { useLifecycle } from "./lifecycle";
import { t } from "../i18n";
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

/** 启动台也按需：它带着工作区历史与打开动作，占着 index 会把笔记首屏撑过预算。
 *  本地块，取回来之前先留一块同色画布，避免白闪。 */
const Launcher = Async("chunk:launcher", chunk.launcher, () => <div class="launcher" />);

/** 设置中心目录大，整块按需加载：没打开过设置的会话不会下载它。 */
const SettingsDialog = Async("chunk:settings", chunk.settings, () => null);

/** 公式 / 图表 / 白板的可视化编辑器：点开某一块时才加载。 */
const ExtEditorHost = Async("chunk:ext-editor", chunk.extEditor);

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

export function App() {
  useGlobalKeys();
  useLifecycle();

  createEffect(() => {
    applyTheme(theme());
  });

  // 笔记入口到挂载之间的耗时：单独一块异步加载，值得和冷启动区分开
  createEffect(
    on(route, (next) => {
      if (next === "notes") mark("notes:route");
    }),
  );

  return (
    <div
      class="app"
      classList={{
        "app--home": route() === "home",
        "app--notes": route() === "notes",
        "is-immersive": immersive(),
      }}
    >
      <Show when={route() === "notes"} fallback={<SharedShell />}>
        <NotesApp />
      </Show>

      <Show when={immersive()}>
        <button class="immersive-exit" title={t("app.exitImmersiveHint")} onClick={toggleImmersive}>
          {t("app.exitImmersive")}
        </button>
      </Show>

      <Show when={extEdit()}>
        <ExtEditorHost />
      </Show>
      <Show when={settingsOpen()}>
        <SettingsDialog />
      </Show>
      <TooltipLayer />
      <ContextMenu />
      <CommandPalette />
      <div class="toast" classList={{ "is-on": toastText() !== "" }}>
        {toastText()}
      </div>
    </div>
  );
}
