import { For, Show, Suspense } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useMode } from "../../app/modes/context";
import { pickTool } from "../../app/modes/tool";
import type { ToolDef } from "../../app/modes/types";
import { setPaletteOpen, showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconSearch, IconSidebarToggle } from "../icons";

const mod = /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘" : "Ctrl";

/** 收起后侧栏整块滑出可视区，复位把手必须留在外面，
 *  否则用户只能靠 Ctrl+B 或命令面板把侧栏找回来。 */
function RestoreHandle(props: { onOpen: () => void }) {
  return (
    <button
      class="side-restore"
      title={t("panel.expand")}
      aria-label={t("panel.expand")}
      onClick={props.onOpen}
    >
      <IconSidebarToggle size={14} />
    </button>
  );
}

/** 当前工具的面板。每个面板各自一个 chunk：换工具时先把侧栏留住，
 *  面板就位再填进来，不必为一次切换把整条侧栏重建一遍。 */
function PanelSlot(props: { tool: () => ToolDef | undefined }) {
  return (
    <Suspense fallback={null}>
      <Show when={props.tool()}>{(item) => <Dynamic component={item().Panel} />}</Show>
    </Suspense>
  );
}

/** 侧栏：搜索入口 → 文字标签 → 当前工具的面板 → 模式自带的脚注。
 *  工具完全由注册表生成，没注册的面板不可能出现在这里。 */
export function Sidebar() {
  const ctx = useMode();
  const tool = () => pickTool(ctx.def, ctx.session.tool);
  const active = () => tool()?.id ?? "";

  return (
    <>
      <Show when={!ctx.session.panelOpen}>
        <RestoreHandle onOpen={() => ctx.patch({ panelOpen: true })} />
      </Show>

      <aside class="side" aria-label={ctx.def.label}>
        <button
          class="side__search"
          title={t("side.searchHint")}
          onClick={() => setPaletteOpen(true)}
        >
          <IconSearch size={12} />
          <span>{t("side.search")}</span>
          <kbd>{mod} K</kbd>
        </button>

        <Show when={ctx.def.tools.length > 1}>
          <div class="side__tabs" role="tablist">
            <For each={ctx.def.tools}>
              {(item) => (
                <button
                  role="tab"
                  aria-selected={active() === item.id}
                  classList={{ "is-on": active() === item.id }}
                  onClick={() => ctx.patch({ tool: item.id, panelOpen: true })}
                >
                  {item.label}
                </button>
              )}
            </For>
          </div>
        </Show>

        <div class="side__body">
          <PanelSlot tool={tool} />
        </div>

        {/* 模式自己的脚注 + 收起按钮：开关就长在侧栏上，不再占标题栏的位置 */}
        <div class="side__foot">
          <div class="sb-main">
            <Dynamic component={ctx.def.Footer} />
          </div>
          <button
            class="sb-collapse"
            title={t("panel.collapse")}
            aria-label={t("panel.collapse")}
            onClick={() => {
              ctx.patch({ panelOpen: false });
              showToast(t("panel.collapsed"));
            }}
          >
            <IconSidebarToggle size={14} />
          </button>
        </div>
      </aside>
    </>
  );
}
