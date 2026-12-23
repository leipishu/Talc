import { ErrorBoundary, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useMode } from "../../app/modes/context";
import { pickTool } from "../../app/modes/tool";
import type { ToolDef } from "../../app/modes/types";
import { t } from "../../i18n";
import { IconSidebarToggle } from "../icons";
import { Rail, RailButton, RailGap } from "./Rail";

/** 当前工具的面板。每个面板各自一个 chunk：换工具时先把侧栏留住，
 *  面板就位再填进来，不必为一次切换把整条侧栏重建一遍。 */
function PanelSlot(props: { tool: () => ToolDef | undefined }) {
  // keyed + 错误边界：某个面板渲染抛错时只替换它自己，切到别的工具立刻恢复，
  // 不会把侧栏的响应式更新一起带崩（表现为"点哪个按钮都不切换"）。
  return (
    <Show when={props.tool()} keyed>
      {(item) => (
        <ErrorBoundary
          fallback={(_error, reset) => (
            <div class="empty-state">
              <p>{t("panel.error")}</p>
              <button type="button" class="git-linkbtn" onClick={() => reset()}>
                {t("panel.retry")}
              </button>
            </div>
          )}
        >
          <Dynamic component={item.Panel} />
        </ErrorBoundary>
      )}
    </Show>
  );
}

/** 侧栏：图标条（工具 / 收起）→ 当前工具的面板 → 模式自带的脚注。
 *
 *  骨架与笔记模式完全一致：左边一条 44px 的图标条，右边才是面板。工具由
 *  注册表生成，没注册的面板不可能出现在这里。收起之后图标条仍然留着——
 *  它本身就是"把侧栏找回来"的入口，不再需要浮在正文边上的复位把手。 */
export function Sidebar() {
  const ctx = useMode();
  const tool = () => pickTool(ctx.def, ctx.session.tool);
  const active = () => tool()?.id ?? "";
  const open = () => ctx.session.panelOpen;

  /** 点同一个：收起 / 展开；点另一个：换工具并展开。与笔记活动条同一套手势。 */
  const show = (id: string) => {
    const same = active() === id;
    ctx.patch({ tool: id, panelOpen: same ? !open() : true });
  };

  return (
    <>
      <Rail label={ctx.def.label}>
        <For each={ctx.def.tools}>
          {(item) => (
            <RailButton
              label={item.label}
              icon={<Dynamic component={item.icon} size={18} />}
              on={() => open() && active() === item.id}
              onClick={() => show(item.id)}
            />
          )}
        </For>

        <RailGap />

        <RailButton
          label={open() ? t("panel.collapse") : t("panel.expand")}
          icon={<IconSidebarToggle size={16} />}
          onClick={() => ctx.patch({ panelOpen: !open() })}
        />
      </Rail>

      <aside class="side" aria-label={ctx.def.label}>
        <div class="side__body">
          <PanelSlot tool={tool} />
        </div>

        {/* 模式自己的脚注：分支 / 变更 / 字数 */}
        <div class="side__foot">
          <div class="sb-main">
            <Dynamic component={ctx.def.Footer} />
          </div>
        </div>
      </aside>
    </>
  );
}
