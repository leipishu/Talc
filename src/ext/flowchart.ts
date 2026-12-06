/** 流程图的可视化编辑：把 Mermaid 源码里最常见的 `flowchart` 子集解析成
 *  「节点 + 连线」两张表，改完再拼回去。
 *
 *  只认得住的语法就返回 null——序列图、甘特图这些结构化编辑帮不上忙，
 *  弹窗退回纯源码编辑，不去猜。 */

export type FlowShape = "rect" | "round" | "diamond" | "circle";

export interface FlowNode {
  id: string;
  label: string;
  shape: FlowShape;
}

export interface FlowEdge {
  from: string;
  to: string;
  label: string;
}

export interface Flowchart {
  header: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
}

const HEADER = /^(flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*$/i;
const NODE = /^([A-Za-z0-9_]+)\s*(?:\[([^\]]*)\]|\{([^}]*)\}|\(\(([^)]*)\)\)|\(([^)]*)\))?\s*$/;
const SKIP = /^(%%|classDef|class |style |linkStyle|click |subgraph|end\b)/i;

function nodeOf(raw: string): FlowNode | null {
  const match = NODE.exec(raw.trim());
  if (!match) return null;
  const id = match[1] ?? "";
  if (!id) return null;
  const [, , rect, diamond, circle, round] = match;
  if (diamond !== undefined) return { id, label: diamond.trim() || id, shape: "diamond" };
  if (circle !== undefined) return { id, label: circle.trim() || id, shape: "circle" };
  if (round !== undefined) return { id, label: round.trim() || id, shape: "round" };
  return { id, label: rect?.trim() || id, shape: "rect" };
}

function merge(map: Map<string, FlowNode>, node: FlowNode): void {
  const previous = map.get(node.id);
  // 后面带标签的定义覆盖前面只有 id 的引用
  if (!previous || previous.label === previous.id) map.set(node.id, node);
  else if (node.label !== node.id) map.set(node.id, node);
}

function edgeOf(line: string, map: Map<string, FlowNode>): FlowEdge | null {
  const parts = line.split("-->");
  if (parts.length !== 2) return null;
  const [rawFrom, rawRest] = parts;
  const bar = /^\|([^|]*)\|/.exec(rawRest?.trim() ?? "");
  const label = bar?.[1]?.trim() ?? "";
  const rawTo = bar ? (rawRest ?? "").trim().slice(bar[0].length) : (rawRest ?? "");

  const from = nodeOf(rawFrom ?? "");
  const to = nodeOf(rawTo);
  if (!from || !to) return null;
  merge(map, from);
  merge(map, to);
  return { from: from.id, to: to.id, label };
}

/** 解析失败返回 null；空源码视为一张空流程图（新建时用）。 */
export function parseFlowchart(src: string): Flowchart | null {
  const lines = src
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim());
  const first = lines.find((line) => line !== "" && !line.startsWith("%%"));
  if (!first) return { header: "flowchart TD", nodes: [], edges: [] };

  const header = HEADER.exec(first);
  if (!header) return null;

  const nodes = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];
  for (const line of lines.slice(lines.indexOf(first) + 1)) {
    if (line === "" || SKIP.test(line)) continue;
    const edge = edgeOf(line, nodes);
    if (edge) {
      edges.push(edge);
      continue;
    }
    const node = nodeOf(line);
    if (!node) return null;
    merge(nodes, node);
  }
  return {
    header: `flowchart ${header[2]?.toUpperCase() ?? "TD"}`,
    nodes: [...nodes.values()],
    edges,
  };
}

function wrapper(node: FlowNode): string {
  const label = node.label.replace(/[[\]{}()]/g, "").trim() || node.id;
  if (node.shape === "diamond") return `{${label}}`;
  if (node.shape === "circle") return `((${label}))`;
  if (node.shape === "round") return `(${label})`;
  return `[${label}]`;
}

export function emitFlowchart(chart: Flowchart): string {
  const lines = [chart.header || "flowchart TD"];
  for (const node of chart.nodes) {
    if (node.label !== node.id || node.shape !== "rect") lines.push(`  ${node.id}${wrapper(node)}`);
  }
  for (const edge of chart.edges) {
    const label = edge.label ? `|${edge.label}|` : "";
    lines.push(`  ${edge.from} -->${label} ${edge.to}`);
  }
  return lines.join("\n");
}

/** 新节点 id：A、B、C…用完之后退到 N1、N2… */
export function nextNodeId(chart: Flowchart): string {
  const used = new Set(chart.nodes.map((node) => node.id));
  for (let index = 0; index < 26; index++) {
    const id = String.fromCharCode(65 + index);
    if (!used.has(id)) return id;
  }
  let index = 1;
  while (used.has(`N${index}`)) index++;
  return `N${index}`;
}

export const FLOW_SHAPES: FlowShape[] = ["rect", "round", "diamond", "circle"];
