import { For, Show } from "solid-js";
import {
  FLOW_SHAPES,
  nextNodeId,
  type FlowEdge,
  type FlowNode,
  type FlowShape,
  type Flowchart,
} from "../../ext/flowchart";
import { t } from "../../i18n";

const SHAPE_GLYPH: Record<FlowShape, string> = {
  rect: "▭",
  round: "▢",
  diamond: "◇",
  circle: "○",
};

function NodeTable(props: {
  nodes: FlowNode[];
  onChange: (index: number, patch: Partial<FlowNode>) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div class="ext-table">
      <For each={props.nodes}>
        {(node, index) => (
          <div class="ext-table__row">
            <code class="ext-table__id">{node.id}</code>
            <input
              class="ext-input"
              value={node.label}
              onInput={(event) => props.onChange(index(), { label: event.currentTarget.value })}
            />
            <select
              class="ext-select"
              value={node.shape}
              onChange={(event) =>
                props.onChange(index(), { shape: event.currentTarget.value as FlowShape })
              }
            >
              <For each={FLOW_SHAPES}>
                {(shape) => <option value={shape}>{SHAPE_GLYPH[shape]}</option>}
              </For>
            </select>
            <button
              class="ext-x"
              title={t("ext.canvas.delete")}
              onClick={() => props.onRemove(index())}
            >
              ×
            </button>
          </div>
        )}
      </For>
    </div>
  );
}

function EdgeTable(props: {
  edges: FlowEdge[];
  ids: string[];
  onChange: (index: number, patch: Partial<FlowEdge>) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div class="ext-table">
      <For each={props.edges}>
        {(edge, index) => (
          <div class="ext-table__row ext-table__row--edge">
            <select
              class="ext-select"
              value={edge.from}
              onChange={(event) => props.onChange(index(), { from: event.currentTarget.value })}
            >
              <For each={props.ids}>{(id) => <option value={id}>{id}</option>}</For>
            </select>
            <span class="ext-table__arrow">→</span>
            <select
              class="ext-select"
              value={edge.to}
              onChange={(event) => props.onChange(index(), { to: event.currentTarget.value })}
            >
              <For each={props.ids}>{(id) => <option value={id}>{id}</option>}</For>
            </select>
            <input
              class="ext-input"
              placeholder={t("ext.mermaid.label")}
              value={edge.label}
              onInput={(event) => props.onChange(index(), { label: event.currentTarget.value })}
            />
            <button
              class="ext-x"
              title={t("ext.canvas.delete")}
              onClick={() => props.onRemove(index())}
            >
              ×
            </button>
          </div>
        )}
      </For>
    </div>
  );
}

/** 流程图的结构编辑：节点一行、连线一行。改的是模型，源码由 `emitFlowchart` 拼。 */
export function FlowBuilder(props: { chart: Flowchart; onChange: (next: Flowchart) => void }) {
  const update = (next: Partial<Flowchart>): void => props.onChange({ ...props.chart, ...next });
  const ids = (): string[] => props.chart.nodes.map((node) => node.id);

  const setNode = (index: number, patch: Partial<FlowNode>): void =>
    update({
      nodes: props.chart.nodes.map((node, i) => (i === index ? { ...node, ...patch } : node)),
    });

  const setEdge = (index: number, patch: Partial<FlowEdge>): void =>
    update({
      edges: props.chart.edges.map((edge, i) => (i === index ? { ...edge, ...patch } : edge)),
    });

  const addNode = (): void => {
    const id = nextNodeId(props.chart);
    update({ nodes: [...props.chart.nodes, { id, label: id, shape: "rect" }] });
  };

  const addEdge = (): void => {
    const from = props.chart.nodes[0]?.id;
    const to = props.chart.nodes[1]?.id ?? from;
    if (!from || !to) return;
    update({ edges: [...props.chart.edges, { from, to, label: "" }] });
  };

  const removeNode = (index: number): void => {
    const id = props.chart.nodes[index]?.id;
    update({
      nodes: props.chart.nodes.filter((_, i) => i !== index),
      edges: props.chart.edges.filter((edge) => edge.from !== id && edge.to !== id),
    });
  };

  const removeEdge = (index: number): void =>
    update({ edges: props.chart.edges.filter((_, i) => i !== index) });

  return (
    <div class="ext-flow">
      <div class="ext-flow__head">
        <span>{t("ext.mermaid.nodes")}</span>
        <button class="ext-chip" onClick={addNode}>
          {t("ext.mermaid.addNode")}
        </button>
      </div>
      <NodeTable nodes={props.chart.nodes} onChange={setNode} onRemove={removeNode} />

      <Show when={props.chart.nodes.length > 0}>
        <div class="ext-flow__head">
          <span>{t("ext.mermaid.edges")}</span>
          <button class="ext-chip" onClick={addEdge}>
            {t("ext.mermaid.addEdge")}
          </button>
        </div>
        <EdgeTable edges={props.chart.edges} ids={ids()} onChange={setEdge} onRemove={removeEdge} />
      </Show>
    </div>
  );
}
