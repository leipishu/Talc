import type { Commit, GraphRow } from "../ipc";

interface LaneState {
  lanes: (string | null)[];
  colors: number[];
  nextColor: number;
}

function firstEmpty(lanes: (string | null)[]): number {
  const idx = lanes.indexOf(null);
  return idx >= 0 ? idx : lanes.length;
}

/** 为提交列表计算提交图泳道行（简化版 Rust git_graph 布局，输出同形 GraphRow）。 */
export function buildGraphRows(commits: Commit[]): GraphRow[] {
  const state: LaneState = { lanes: [], colors: [], nextColor: 1 };
  return commits.map((commit, idx) => buildOne(commit, idx, state));
}

function mergingLaneIndices(lanes: (string | null)[], lane: number, hash: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < lanes.length; i += 1) {
    if (i !== lane && lanes[i] !== null && lanes[i] === hash) out.push(i);
  }
  return out;
}

function throughSpans(lanes: (string | null)[], lane: number, merging: number[], colors: number[]) {
  const out: { from: number; to: number; color: number }[] = [];
  lanes.forEach((hash, l) => {
    if (l !== lane && hash !== null && !merging.includes(l))
      out.push({ from: l, to: l, color: colors[l] ?? 0 });
  });
  return out;
}

function buildOne(commit: Commit, idx: number, state: LaneState): GraphRow {
  const existingIdx = state.lanes.findIndex((hash) => hash === commit.hash);
  const lane = existingIdx >= 0 ? existingIdx : idx === 0 ? 0 : firstEmpty(state.lanes);
  if (state.colors[lane] === undefined) state.colors[lane] = lane === 0 ? 0 : state.nextColor++ % 6;

  const fromAbove = existingIdx >= 0 && state.lanes[lane] === commit.hash;
  const color = state.colors[lane] ?? 0;
  const mergingLanes = mergingLaneIndices(state.lanes, lane, commit.hash);
  const joins = mergingLanes.map((l) => ({ lane: l, color: state.colors[l] ?? 1 }));
  const through = throughSpans(state.lanes, lane, mergingLanes, state.colors);

  for (const l of mergingLanes) state.lanes[l] = null;
  state.lanes[lane] = commit.parents[0] ?? null;

  const edges: { to: number; color: number }[] = [];
  for (const parent of commit.parents.slice(1)) {
    const target = state.lanes.findIndex((h) => h === parent);
    const pl = target >= 0 ? target : firstEmpty(state.lanes);
    if (state.colors[pl] === undefined) state.colors[pl] = (state.nextColor++ % 5) + 1;
    state.lanes[pl] = parent;
    edges.push({ to: pl, color: state.colors[pl] ?? 1 });
  }

  return { commit, lane, color, fromAbove, through, joins, edges };
}
