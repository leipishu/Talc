import type { GraphEdge, GraphNode } from "../../ipc/notes";

/** Canvas 绘制。与交互分离：这里只认"位置 + 变换 + 主题"，
 *  不读信号、不挂事件，改绘制不会牵动拖拽逻辑。 */

export interface GraphTheme {
  edge: string;
  edgeHot: string;
  label: string;
  halo: string;
  unresolved: string;
  groups: string[];
  /** Canvas 的 `font` 不认 CSS 变量，字体族必须解析成具体值 */
  font: string;
}

const GROUP_TOKENS = [
  "--accent-blue",
  "--accent-amber",
  "--accent-green",
  "--accent-violet",
  "--accent-rose",
  "--accent",
];

export function readTheme(el: HTMLElement): GraphTheme {
  const style = getComputedStyle(el);
  const pick = (name: string, fallback: string): string =>
    style.getPropertyValue(name).trim() || fallback;
  return {
    edge: pick("--stroke", "rgba(127, 127, 127, 0.3)"),
    edgeHot: pick("--accent-blue", "#6ea8f0"),
    label: pick("--text-2", "#a1a1a6"),
    halo: pick("--bg-canvas", "#1c1c1e"),
    unresolved: pick("--text-3", "#6e6e73"),
    groups: GROUP_TOKENS.map((token) => pick(token, "#93b29a")),
    font: `11px ${pick("--font-ui", "system-ui")}`,
  };
}

/** 分组 = 第一个标签的第一段。没有标签的归到最后一档（中性色）。
 *  用标签而不是目录：目录是文件系统的偶然结果，标签才是用户自己画的分组。 */
export function groupOf(node: GraphNode, buckets: number): number {
  const tag = node.tags[0]?.split("/")[0];
  if (!tag) return buckets - 1;
  let hash = 0;
  for (let i = 0; i < tag.length; i++) hash = (hash * 31 + tag.charCodeAt(i)) % 100_003;
  return hash % (buckets - 1);
}

export interface DrawArgs {
  ctx: CanvasRenderingContext2D;
  nodes: GraphNode[];
  edges: GraphEdge[];
  x: Float32Array;
  y: Float32Array;
  group: Int8Array;
  theme: GraphTheme;
  view: { k: number; tx: number; ty: number };
  hover: number;
  center: number;
  /** 当前笔记的节点下标：常驻一圈高亮，让人一眼看到"我在哪" */
  active: number;
  /** 脉冲进度 0–1；null 表示没有正在播放的高亮动画 */
  ping: number | null;
  width: number;
  height: number;
}

function radiusOf(degree: number): number {
  return 2.6 + Math.min(5.4, Math.sqrt(degree) * 1.4);
}

export function drawGraph(args: DrawArgs): void {
  const { ctx, nodes, edges, x, y, view, theme, width, height } = args;
  ctx.clearRect(0, 0, width, height);

  const sx = (index: number): number => x[index] * view.k + view.tx;
  const sy = (index: number): number => y[index] * view.k + view.ty;
  const index = new Map<string, number>();
  nodes.forEach((node, i) => index.set(node.id, i));

  // 所有边一条路径：1000 节点 2500 边逐条 stroke 会让每帧多几千次状态切换
  ctx.lineWidth = 1;
  ctx.strokeStyle = theme.edge;
  ctx.beginPath();
  for (const edge of edges) {
    const a = index.get(edge.source);
    const b = index.get(edge.target);
    if (a === undefined || b === undefined) continue;
    ctx.moveTo(sx(a), sy(a));
    ctx.lineTo(sx(b), sy(b));
  }
  ctx.stroke();

  drawHotEdges(args, index, sx, sy);

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const r = radiusOf(node.degree) * (args.hover === i ? 1.6 : 1);
    ctx.beginPath();
    ctx.arc(sx(i), sy(i), Math.max(1.5, r), 0, Math.PI * 2);
    ctx.fillStyle = node.resolved ? theme.groups[args.group[i]] : theme.unresolved;
    ctx.globalAlpha = node.resolved ? 0.92 : 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (!node.resolved) {
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = theme.unresolved;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  drawRings(args, sx, sy);
  drawLabels(args, sx, sy);
}

/** 三圈标记，从"最不重要"画到"最重要"：
 *  局部图谱的中心用虚线（它是范围，不是位置），当前笔记用实线，
 *  刚跳过来的那一下再加一圈扩散脉冲。 */
function drawRings(
  args: DrawArgs,
  sx: (index: number) => number,
  sy: (index: number) => number,
): void {
  const { ctx, nodes, theme, center, active, ping } = args;
  const ringAt = (index: number, extra: number): void => {
    ctx.beginPath();
    ctx.arc(sx(index), sy(index), radiusOf(nodes[index].degree) + extra, 0, Math.PI * 2);
  };

  if (center >= 0 && center !== active) {
    ringAt(center, 4);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = theme.edgeHot;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (active >= 0) {
    ringAt(active, 4);
    ctx.strokeStyle = theme.edgeHot;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  if (ping !== null && active >= 0) {
    // 扩散到 18px 处淡出：光点变大容易看成"节点变胖"，画圈才像"指了一下"
    const spread = 4 + ping * 18;
    ctx.globalAlpha = (1 - ping) * 0.8;
    ringAt(active, spread);
    ctx.strokeStyle = theme.edgeHot;
    ctx.lineWidth = 2 * (1 - ping) + 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** 悬停时把它与邻居的连线提出来：节点一多，光靠高亮圆点看不出"连着谁"。 */
function drawHotEdges(
  args: DrawArgs,
  index: Map<string, number>,
  sx: (index: number) => number,
  sy: (index: number) => number,
): void {
  const { ctx, edges, nodes, theme, hover } = args;
  if (hover < 0) return;
  const id = nodes[hover]?.id;
  if (!id) return;

  ctx.beginPath();
  for (const edge of edges) {
    if (edge.source !== id && edge.target !== id) continue;
    const a = index.get(edge.source);
    const b = index.get(edge.target);
    if (a === undefined || b === undefined) continue;
    ctx.moveTo(sx(a), sy(a));
    ctx.lineTo(sx(b), sy(b));
  }
  ctx.strokeStyle = theme.edgeHot;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawLabels(
  args: DrawArgs,
  sx: (index: number) => number,
  sy: (index: number) => number,
): void {
  const { ctx, nodes, theme, view, hover, center } = args;
  // 缩得太小的时候满屏文字只是噪点；放大到能读再画，最多画 240 条
  const all = view.k >= 1.35;
  ctx.font = theme.font;
  ctx.textBaseline = "middle";
  let drawn = 0;

  for (let i = 0; i < nodes.length; i++) {
    const forced = i === hover || i === center;
    if (!forced && (!all || drawn >= 240)) continue;
    drawn += 1;
    const label = nodes[i].label;
    const px = sx(i) + radiusOf(nodes[i].degree) + 4;
    const py = sy(i);
    ctx.lineWidth = 3;
    ctx.strokeStyle = theme.halo;
    ctx.strokeText(label, px, py);
    ctx.fillStyle = forced ? theme.edgeHot : theme.label;
    ctx.fillText(label, px, py);
  }
}
