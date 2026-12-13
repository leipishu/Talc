import { Show, onMount } from "solid-js";
import { ContextMenu } from "../ui/shell/ContextMenu";
import { TooltipLayer } from "../ui/shell/TooltipLayer";
import { Async } from "./async";
import { chunk } from "./chunks";
import { target } from "./export/state";
import { watchExternalOpen } from "./externalOpen";
import { useLifecycle } from "./lifecycle";
import { useGlobalKeys } from "./useGlobalKeys";

/** 导出弹窗按需加载：选项面板与格式清单不该进启动包。
 *  目标为空时不挂它，模块也就不会下载。 */
const ExportDialog = Async("chunk:export-dialog", chunk.exportDialog, () => null);

/** 首帧之后才挂上的外壳运行时：快捷键、生命周期副作用、右键菜单与 tooltip 层。
 *
 *  这几样都不参与「画第一屏」：快捷键要等用户按键，右键菜单要等用户右键，
 *  生命周期里最急的也只是 600ms 后开始的外部改动轮询。把它们挡在启动图之外，
 *  首屏少走二十来个模块（`modes/store` 的整条链、编辑器格式化、文件操作、
 *  链接守卫都在里面），换来的是窗口露面那一刻就已经能打字、能点卡片。
 *
 *  代价：露面前后的几十毫秒里按快捷键不会响应。窗口还没显示，按不到。 */
export function ShellRuntime() {
  useGlobalKeys();
  useLifecycle();
  // 从资源管理器双击进来的 `.md`：挂载后才有标签与路由可切，不能更早
  onMount(watchExternalOpen);

  return (
    <>
      <TooltipLayer />
      <ContextMenu />
      <Show when={target()}>
        <ExportDialog />
      </Show>
    </>
  );
}
