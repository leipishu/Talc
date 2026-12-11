import { For } from "solid-js";
import type { ScriptKind, SiteScript } from "../../ipc";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";

/** 每一类命令一个点色：装依赖是强调色（没它什么都跑不了），
 *  清理是危险色（它删东西），其余按用途分。 */
const COLOR: Record<ScriptKind, string> = {
  install: "var(--accent)",
  server: "var(--accent-blue)",
  build: "var(--text-2)",
  deploy: "var(--accent-blue)",
  check: "var(--text-3)",
  clean: "var(--danger)",
  other: "var(--text-meta)",
};

/** 行与行只隔 2px：命令是"一张表"，不是一组卡片，太松就散开了。 */
const LIST = { display: "grid", gap: "2px" } as const;

const DOT = {
  display: "inline-block",
  width: "6px",
  height: "6px",
  "border-radius": "50%",
  background: "currentColor",
} as const;

/** 图标列只有 10px：`.fav__row` 原本给 18px 的图标用，点更窄。 */
const ROW = { "grid-template-columns": "10px minmax(0, 1fr) auto" } as const;

const STACK = {
  display: "flex",
  "flex-direction": "column",
  gap: "1px",
  "min-width": "0",
} as const;

function labelOf(script: SiteScript): string {
  return script.kind === "install" ? t("dev.script.install") : script.id;
}

/** 命令清单：一行一条，右边是运行按钮。
 *
 *  骨架用 `.fav__row`（三列 + 悬停），与启动台的收藏行同一套手感；
 *  在 268px 的侧栏里也放得下。 */
export function DevScripts(props: {
  scripts: SiteScript[];
  busy: boolean;
  onRun: (script: SiteScript) => void;
}) {
  return (
    <div style={LIST}>
      <For each={props.scripts}>
        {(script) => (
          <div class="fav__row" style={ROW}>
            <span style={{ color: COLOR[script.kind], display: "grid", "place-items": "center" }}>
              <span style={DOT} />
            </span>
            <span style={STACK}>
              <span class="fav__name">{labelOf(script)}</span>
              <span class="wcard__path" title={script.display}>
                {script.display}
              </span>
            </span>
            <Button
              size="sm"
              appearance="ghost"
              disabled={props.busy}
              onClick={() => props.onRun(script)}
            >
              {t("dev.run")}
            </Button>
          </div>
        )}
      </For>
    </div>
  );
}
