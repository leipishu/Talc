import { For, Show, Suspense, createMemo, createResource, createSignal, lazy } from "solid-js";
import type { GraphData } from "../../ipc/notes";
import { t } from "../../i18n";
import * as api from "../index/api";
import { indexRev } from "../index/state";
import { openPath } from "../links/open";
import { activeTab } from "../store/tabs";
import { relativeOf } from "../fs";
import { workspace } from "../store/workspace";
import { GraphMenu } from "./menu";
import { closeGraph, filters, patchFilters } from "./store";

/** 图谱面板。
 *
 *  过滤条件的变化直接重取数据：节点与边都在 Rust 侧裁好，前端不做
 *  "先拿全图再过滤"——那样一万篇的库每改一个开关都要重传几 MB。 */

const EMPTY: GraphData = { nodes: [], edges: [] };

/** 画布引擎与启动台图谱共用；按需加载，不进入笔记首屏的静态闭包。 */
const GraphCanvas = lazy(() =>
  import("./GraphCanvas").then((module) => ({ default: module.GraphCanvas })),
);

function Toggle(props: { on: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      class="ngraph__toggle"
      classList={{ "is-on": props.on }}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

function GraphBar(props: { current: string | null }) {
  const f = filters;
  const toggleLocal = (): void => {
    if (f().focus) patchFilters({ focus: null, depth: 0 });
    else patchFilters({ focus: props.current, depth: 1 });
  };

  return (
    <header class="ngraph__bar">
      <input
        class="ngraph__input"
        placeholder={t("notes.graph.search")}
        value={f().search}
        onInput={(event) => patchFilters({ search: event.currentTarget.value })}
      />
      <input
        class="ngraph__input ngraph__input--tag"
        placeholder={t("notes.graph.tag")}
        value={f().tag}
        onInput={(event) => patchFilters({ tag: event.currentTarget.value })}
      />
      <Toggle
        on={f().orphans}
        label={t("notes.graph.orphans")}
        onClick={() => patchFilters({ orphans: !f().orphans })}
      />
      <Toggle
        on={f().unresolved}
        label={t("notes.graph.unresolved")}
        onClick={() => patchFilters({ unresolved: !f().unresolved })}
      />
      <Toggle
        on={f().focus !== null}
        label={t("notes.graph.local")}
        disabled={f().focus === null && props.current === null}
        onClick={toggleLocal}
      />
      <Show when={f().focus}>
        <div class="ngraph__depth">
          <For each={[1, 2, 3]}>
            {(step) => (
              <Toggle
                on={f().depth === step}
                label={String(step)}
                onClick={() => patchFilters({ depth: step })}
              />
            )}
          </For>
        </div>
      </Show>
      <div class="ngraph__gap" />
      <Toggle on={false} label={t("notes.graph.close")} onClick={closeGraph} />
    </header>
  );
}

function GraphStage(props: {
  data: GraphData;
  center: string | null;
  activeId: string | null;
  onOpen: (id: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
}) {
  return (
    <div class="ngraph__stage">
      <Show
        when={props.data.nodes.length > 0}
        fallback={
          <div class="nempty">
            <p class="nempty__title">{t("notes.graph.empty")}</p>
            <p class="nempty__hint">{t("notes.graph.emptyHint")}</p>
          </div>
        }
      >
        <Suspense
          fallback={
            <div class="nempty">
              <p class="nempty__title">{t("embed.loading")}</p>
            </div>
          }
        >
          <GraphCanvas
            root={workspace.vault ?? ""}
            nodes={props.data.nodes}
            edges={props.data.edges}
            centerId={props.center}
            activeId={props.activeId}
            onOpen={props.onOpen}
            onLocal={(id) => patchFilters({ focus: id, depth: filters().depth || 1 })}
            onMenu={props.onMenu}
          />
        </Suspense>
      </Show>
    </div>
  );
}

export function GraphView() {
  const [data] = createResource(
    () => ({ vault: workspace.vault, rev: indexRev(), f: filters() }),
    async (src): Promise<GraphData> => {
      if (!src.vault) return EMPTY;
      try {
        return await api.graph(src.vault, {
          tag: src.f.tag.trim() || null,
          search: src.f.search.trim() || null,
          focus: src.f.focus,
          depth: src.f.depth,
          orphans: src.f.orphans,
          unresolved: src.f.unresolved,
        });
      } catch {
        return EMPTY;
      }
    },
  );

  const graph = (): GraphData => data() ?? EMPTY;
  const current = createMemo(() => {
    const path = activeTab()?.path;
    const vault = workspace.vault;
    return path && vault ? relativeOf(vault, path) : null;
  });

  // 未解析节点在磁盘上还没有文件：点它只忽略，不顺手建一个空文件。
  // 点节点是"带我去看这篇"：先关掉图谱，否则笔记在下面打开了也看不见。
  const openNode = (id: string): void => {
    if (id.startsWith("?")) return;
    closeGraph();
    void openPath(id);
  };

  const [menu, setMenu] = createSignal<{ x: number; y: number; id: string } | null>(null);

  return (
    <section class="ngraph" data-tour="graph" aria-label={t("notes.graph.title")}>
      <GraphBar current={current()} />
      <GraphStage
        data={graph()}
        center={filters().focus}
        activeId={current()}
        onOpen={openNode}
        onMenu={(id, x, y) => setMenu({ id, x, y })}
      />
      <footer class="ngraph__foot">
        <span>
          {t("notes.graph.count", { nodes: graph().nodes.length, edges: graph().edges.length })}
        </span>
        <span class="ngraph__tip">{t("notes.graph.tip")}</span>
      </footer>

      <Show when={menu()}>
        {(state) => (
          <GraphMenu x={state().x} y={state().y} id={state().id} onClose={() => setMenu(null)} />
        )}
      </Show>
    </section>
  );
}
