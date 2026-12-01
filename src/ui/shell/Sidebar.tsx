import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useMode } from "../../app/modes/context";
import { pickTool } from "../../app/modes/tool";
import { setPaletteOpen, showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconSearch, IconSidebarToggle } from "../icons";

const mod = /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘" : "Ctrl";

/** 侧栏：搜索入口 → 文字标签 → 当前工具的面板 → 模式自带的脚注。
 *  工具完全由注册表生成，没注册的面板不可能出现在这里。 */
export function Sidebar() {
  const ctx = useMode();
  const tool = () => pickTool(ctx.def, ctx.session.tool);
  const active = () => tool()?.id ?? "";

  return (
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
        <Show when={tool()}>{(item) => <Dynamic component={item().Panel} />}</Show>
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
  );
}
