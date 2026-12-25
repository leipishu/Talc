import type { GraphRow } from "../../ipc";

/**
 * 提交图的行高与列宽：与 CSS `.ggraph__row` 的高度保持一致，
 * 比例对齐 VS Code 源码管理图（22px 行高、11px 列宽、5px 圆角半径）。
 */
export const ROW_H = 22;
export const LANE_W = 11;
/** 调色板槽位数，对应 git.css 里的 `--git-lane-0..9`。 */
export const LANE_COUNT = 10;

const HALF = ROW_H / 2;
const CURVE_R = 5;
const TOP = HALF - CURVE_R;
const BOTTOM = HALF + CURVE_R;

export type GraphPathKind = "through" | "shift" | "join" | "stem" | "merge";
export type GraphNodeKind = "normal" | "merge" | "head";

export interface GraphPath {
  d: string;
  color: number;
  kind: GraphPathKind;
}

export interface GraphNode {
  x: number;
  y: number;
  color: number;
  kind: GraphNodeKind;
}

export interface RowGeometry {
  width: number;
  paths: GraphPath[];
  node: GraphNode;
}

/** 第 `lane` 列的中心 x（0 起，最左留出一个列宽）。 */
export function laneX(lane: number): number {
  return (lane + 1) * LANE_W;
}

/** 最大列号为 `maxLane` 时的画布宽度：列数加一，右侧留出圆弧与圆点的余量。 */
export function graphWidth(maxLane: number): number {
  return (Math.max(0, maxLane) + 2) * LANE_W;
}

export function laneColor(color: number): string {
  const slot = ((color % LANE_COUNT) + LANE_COUNT) % LANE_COUNT;
  return `var(--git-lane-${slot})`;
}

/** 列左移：竖线 → 左上圆角 → 水平线 → 左下圆角 → 竖线。 */
function shiftPath(from: number, to: number): string {
  const x1 = laneX(from);
  const x2 = laneX(to);
  return (
    `M${x1} 0V${TOP}` +
    `A${CURVE_R} ${CURVE_R} 0 0 1 ${x1 - CURVE_R} ${HALF}` +
    `H${x2 + CURVE_R}` +
    `A${CURVE_R} ${CURVE_R} 0 0 0 ${x2} ${BOTTOM}` +
    `V${ROW_H}`
  );
}

/** 重复列汇入节点：从上方整列宽圆弧弯到行中线，再水平接到节点。 */
function joinPath(lane: number, circleX: number): string {
  const x = laneX(lane);
  return `M${x} 0A${LANE_W} ${LANE_W} 0 0 1 ${x - LANE_W} ${HALF}H${circleX}`;
}

/** 合并连线：从节点水平向右，到目标列左侧后以列宽为半径弯下。 */
function mergePath(circleX: number, to: number): string {
  const bend = to * LANE_W;
  const end = laneX(to);
  if (bend <= circleX) return `M${circleX} ${HALF}A${LANE_W} ${LANE_W} 0 0 1 ${end} ${ROW_H}`;
  return `M${circleX} ${HALF}H${bend}A${LANE_W} ${LANE_W} 0 0 1 ${end} ${ROW_H}`;
}

function nodeKind(row: GraphRow): GraphNodeKind {
  if (row.commit.labels.some((label) => label.is_head)) return "head";
  return row.commit.parents.length > 1 ? "merge" : "normal";
}

/** 一行的绘制数据：贯穿泳道、重复列、节点竖线与合并连线，最后画节点圆点。 */
export function rowGeometry(row: GraphRow, maxLane: number): RowGeometry {
  const width = graphWidth(maxLane);
  const paths: GraphPath[] = [];
  const cx = laneX(row.lane);

  for (const span of row.through) {
    const straight = span.from === span.to;
    paths.push({
      d: straight ? `M${laneX(span.from)} 0V${ROW_H}` : shiftPath(span.from, span.to),
      color: span.color,
      kind: straight ? "through" : "shift",
    });
  }
  for (const join of row.joins) {
    paths.push({ d: joinPath(join.lane, cx), color: join.color, kind: "join" });
  }
  if (row.fromAbove) {
    paths.push({ d: `M${cx} 0V${HALF}`, color: row.color, kind: "stem" });
  }
  if (row.commit.parents.length > 0) {
    paths.push({ d: `M${cx} ${HALF}V${ROW_H}`, color: row.color, kind: "stem" });
  }
  for (const edge of row.edges) {
    if (edge.to <= row.lane) continue;
    paths.push({ d: mergePath(cx, edge.to), color: edge.color, kind: "merge" });
  }

  return {
    width,
    paths,
    node: { x: cx, y: HALF, color: row.color, kind: nodeKind(row) },
  };
}

/** 单行涉及的最大列号：文字跟在当前行的点与连线之后，而不是按全表最宽列强制对齐。 */
export function rowMaxLane(row: GraphRow): number {
  let max = row.lane;
  for (const span of row.through) max = Math.max(max, span.from, span.to);
  for (const join of row.joins) max = Math.max(max, join.lane);
  for (const edge of row.edges) max = Math.max(max, edge.to);
  return Math.min(max, 19);
}

/** 一组行里出现过的最大列号（封顶 19，避免异常历史把图撑得过宽）。 */
export function maxLaneOf(rows: GraphRow[]): number {
  let max = 0;
  for (const row of rows) max = Math.max(max, rowMaxLane(row));
  return max;
}
