import { Dynamic } from "solid-js/web";
import { useMode } from "../../app/modes/context";
import { t } from "../../i18n";
import type { ToolDef } from "../../app/modes/types";
import { IconChevron } from "../icons";

export function Panel(props: { tool: ToolDef }) {
  const ctx = useMode();

  return (
    <aside class="panel" style={{ width: `${ctx.session.panelWidth}px` }}>
      <header class="panel__head">
        <span class="panel__title">{props.tool.label}</span>
        <button
          class="icon-btn"
          title={t("panel.collapse")}
          onClick={() => ctx.patch({ panelOpen: false })}
        >
          <IconChevron size={11} />
        </button>
      </header>
      <div class="panel__body">
        <Dynamic component={props.tool.Panel} />
      </div>
    </aside>
  );
}
