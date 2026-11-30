import { For } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useMode } from "../../app/modes/context";

/** 工具条完全由模式注册表生成：没注册的工具，不可能出现在这个模式里。 */
export function ToolRail() {
  const ctx = useMode();
  const active = () => ctx.session.tool || ctx.def.tools[0]?.id;

  return (
    <nav class="rail" aria-label={`${ctx.def.label}工具`}>
      <For each={ctx.def.tools}>
        {(tool) => (
          <button
            class="rail__item"
            classList={{ "is-on": active() === tool.id }}
            title={tool.label}
            onClick={() => ctx.patch({ tool: tool.id, panelOpen: true })}
          >
            <Dynamic component={tool.icon} size={17} />
          </button>
        )}
      </For>
    </nav>
  );
}
