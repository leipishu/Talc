import { For, Show, createMemo, createResource, createSignal, onCleanup } from "solid-js";
import { relativeTo } from "../../app/paths";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import type { GraphData } from "../../ipc/notes";
import { TreeMenu, type MenuItem } from "../../notes/explorer/TreeMenu";
import { GraphCanvas } from "../../notes/graph/GraphCanvas";
import { IconGraph } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { loadNotesGraph, type GraphFilterState } from "./insights";

const EMPTY: GraphData = { nodes: [], edges: [] };

/** 搜索/标签输入做防抖：不把逐键输入变成逐次 IPC。 */
function useDebouncedInput(delay = 250) {
  const [text, setText] = createSignal("");
  const [value, setValue] = createSignal("");
  let timer: number | undefined;
  onCleanup(() => window.clearTimeout(timer));
  const queue = (next: string) => {
    setText(next);
    window.clearTimeout(timer);
    timer = window.setTimeout(() => setValue(next.trim()), delay);
  };
  return { text, value, queue };
}

function useGraphState(entry: () => WorkspaceEntry) {
  const search = useDebouncedInput();
  const tag = useDebouncedInput();
  const [orphans, setOrphans] = createSignal(true);
  const [unresolved, setUnresolved] = createSignal(false);
  const [focus, setFocus] = createSignal<string | null>(null);
  const [depth, setDepth] = createSignal(1);
  const filter = createMemo<GraphFilterState>(() => ({
    tag: tag.value(),
    search: search.value(),
    orphans: orphans(),
    unresolved: unresolved(),
    focus: focus(),
    depth: depth(),
  }));
  const [graph] = createResource(
    () => ({ root: entry().root, filter: filter() }),
    (src) => loadNotesGraph(src.root, src.filter),
  );
  const data = (): GraphData => graph() ?? EMPTY;
  const activeId = () =>
    entry().lastDoc ? relativeTo(entry().root, entry().lastDoc) || null : null;
  const focusHere = (id: string) => {
    setFocus(id);
    setDepth(1);
  };
  return {
    search,
    tag,
    orphans,
    setOrphans,
    unresolved,
    setUnresolved,
    focus,
    setFocus,
    depth,
    setDepth,
    focusHere,
    graph,
    data,
    activeId,
  };
}

type GraphState = ReturnType<typeof useGraphState>;

function Toggle(props: { on: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      class="ngraph__toggle ui-hit"
      classList={{ "is-on": props.on }}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

function GraphToolbar(props: { state: GraphState }) {
  const s = () => props.state;
  const toggleLocal = () => {
    if (s().focus()) s().setFocus(null);
    else if (s().activeId()) s().focusHere(s().activeId() ?? "");
  };
  return (
    <div class="ngraph__bar">
      <input
        class="ngraph__input"
        placeholder={t("notes.graph.search")}
        value={s().search.text()}
        onInput={(event) => s().search.queue(event.currentTarget.value)}
      />
      <input
        class="ngraph__input ngraph__input--tag"
        placeholder={t("notes.graph.tag")}
        value={s().tag.text()}
        onInput={(event) => s().tag.queue(event.currentTarget.value)}
      />
      <Toggle
        on={s().orphans()}
        label={t("notes.graph.orphans")}
        onClick={() => s().setOrphans((value) => !value)}
      />
      <Toggle
        on={s().unresolved()}
        label={t("notes.graph.unresolved")}
        onClick={() => s().setUnresolved((value) => !value)}
      />
      <Toggle
        on={s().focus() !== null}
        label={t("notes.graph.local")}
        disabled={s().focus() === null && s().activeId() === null}
        onClick={toggleLocal}
      />
      <Show when={s().focus()}>
        <div class="ngraph__depth">
          <For each={[1, 2, 3]}>
            {(step) => (
              <Toggle
                on={s().depth() === step}
                label={String(step)}
                onClick={() => s().setDepth(step)}
              />
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

function GraphStage(props: { state: GraphState; entry: WorkspaceEntry; actions: LauncherActions }) {
  const [menu, setMenu] = createSignal<{ x: number; y: number; id: string } | null>(null);
  const openNode = (id: string) => {
    if (!id.startsWith("?")) props.actions.openDocument(props.entry, id);
  };
  const menuItems = (id: string): MenuItem[] => {
    if (id.startsWith("?")) return [];
    return [
      { label: t("notes.graph.open"), run: () => openNode(id) },
      { label: t("notes.graph.focusHere"), run: () => props.state.focusHere(id) },
    ];
  };
  return (
    <>
      <div class="ngraph__stage">
        <Show
          when={props.state.data().nodes.length > 0}
          fallback={
            <div class="wtb-empty wtb-graph__empty">
              <p class="wtb-empty__text">{t("notes.graph.empty")}</p>
              <p class="wtb-muted">{t("notes.graph.emptyHint")}</p>
            </div>
          }
        >
          <GraphCanvas
            root={props.entry.root}
            nodes={props.state.data().nodes}
            edges={props.state.data().edges}
            centerId={props.state.focus()}
            activeId={props.state.activeId()}
            onOpen={openNode}
            onLocal={props.state.focusHere}
            onMenu={(id, x, y) => setMenu({ id, x, y })}
          />
        </Show>
      </div>
      <footer class="ngraph__foot">
        <span>
          {t("notes.graph.count", {
            nodes: props.state.data().nodes.length,
            edges: props.state.data().edges.length,
          })}
        </span>
        <span class="ngraph__tip">{t("notes.graph.tip")}</span>
      </footer>
      <Show when={menu()}>
        {(state) => (
          <Show when={menuItems(state().id).length > 0}>
            <TreeMenu
              x={state().x}
              y={state().y}
              items={menuItems(state().id)}
              onClose={() => setMenu(null)}
            />
          </Show>
        )}
      </Show>
    </>
  );
}

/** 笔记详情里的真实图谱：复用笔记模式的画布引擎与 Worker，筛选交给 Rust 侧计算。 */
export function GraphCard(props: { entry: WorkspaceEntry; actions: LauncherActions }) {
  const state = useGraphState(() => props.entry);
  return (
    <article class="wtb-card wtb-graph">
      <header class="wtb-card__head">
        <div>
          <h2>{t("notes.graph.title")}</h2>
          <p>
            {t("launcher.detail.graphSummary", {
              notes: state.data().nodes.length,
              links: state.data().edges.length,
            })}
          </p>
        </div>
        <div class="single__actions">
          <Show when={state.graph.loading}>
            <span class="wtb-pill">{t("embed.loading")}</span>
          </Show>
          <Button
            size="sm"
            appearance="soft"
            icon={<IconGraph size={14} />}
            onClick={() => props.actions.openGraph(props.entry)}
          >
            {t("launcher.detail.openGraph")}
          </Button>
        </div>
      </header>
      <div class="wtb-graph__panel">
        <GraphToolbar state={state} />
        <GraphStage state={state} entry={props.entry} actions={props.actions} />
      </div>
    </article>
  );
}
