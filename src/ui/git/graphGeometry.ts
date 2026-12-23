import type { GraphRow } from "../../ipc";

/** 提交图的行高与列宽：与 CSS `.ggraph__row` 的高度保持一致。 */
export const ROW_H = 24;
export const LANE_W = 14;
/** 调色板槽位数，对应 git.css 里的 `--git-lane-0..9`。 */
export const LANE_COUNT = 10;

export interface GraphPath {
  d: string;
  color: number;
  kind: "through" | "edge";
}

export interface GraphNode {
  x: number;
  y: number;
  color: number;
}

export interface RowGeometry {
  width: number;
  paths: GraphPath[];
  node: GraphNode;
}

export function laneX(lane: number): number {
  return lane * LANE_W + LANE_W / 2;
}

export function graphWidth(maxLane: number): number {
  return Math.max(2, maxLane + 1) * LANE_W + 6;
}

export function laneColor(color: number): string {
  const slot = ((color % LANE_COUNT) + LANE_COUNT) % LANE_COUNT;
  return `var(--git-lane-${slot})`;
}

/** 一行的绘制数据：贯穿列画竖线，节点到父提交画弯线（同列由竖线覆盖），再画节点圆点。 */
export function rowGeometry(row: GraphRow, maxLane: number): RowGeometry {
  const width = graphWidth(maxLane);
  const paths: GraphPath[] = [];
  for (const span of row.through) {
    const x = laneX(span.lane);
    paths.push({ d: `M${x} 0V${ROW_H}`, color: span.color, kind: "through" });
  }
  const mid = ROW_H / 2;
  const x0 = laneX(row.lane);
  for (const edge of row.edges) {
    if (edge.to === row.lane) continue;
    const x1 = laneX(edge.to);
    paths.push({
      d: `M${x0} ${mid}C${x0} ${mid + 9} ${x1} ${ROW_H - 9} ${x1} ${ROW_H}`,
      color: edge.color,
      kind: "edge",
    });
  }
  return { width, paths, node: { x: x0, y: mid, color: row.color } };
}

/** 一组行里出现过的最大列号（至少 1，保证只有一条线时也有留白）。 */
export function maxLaneOf(rows: GraphRow[]): number {
  let max = 1;
  for (const row of rows) {
    max = Math.max(max, row.lane);
    for (const span of row.through) max = Math.max(max, span.lane);
    for (const edge of row.edges) max = Math.max(max, edge.to);
  }
  return Math.min(max, 19);
}
