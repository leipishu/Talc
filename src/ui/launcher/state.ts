import { createMemo, createSignal } from "solid-js";
import { workspaces } from "../../app/workspaces";
import {
  compareEntries,
  excludeLatest,
  filterEntries,
  isLatestVisible,
  latestOf,
  type Filter,
} from "./data";

/** 启动台的全部视图状态。逻辑留在组件之外，组件只负责画。 */
export function createLauncherState() {
  const [query, setQuery] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("all");
  const [selected, setSelected] = createSignal<string | null>(null);

  const counts = createMemo<Record<Filter, number>>(() => {
    const out: Record<Filter, number> = { all: 0, blog: 0, notes: 0, simple: 0 };
    for (const entry of workspaces()) out[entry.mode] += 1;
    out.all = workspaces().length;
    return out;
  });

  const latest = createMemo(() => latestOf(workspaces()));
  const sorted = createMemo(() => [...workspaces()].sort(compareEntries));
  const visible = createMemo(() => filterEntries(sorted(), query(), filter()));
  const showLatest = createMemo(() => isLatestVisible(latest(), visible(), filter()));
  const rest = createMemo(() => excludeLatest(visible(), latest(), showLatest()));
  const order = createMemo(() => {
    const last = latest();
    return showLatest() && last ? [last, ...rest()] : rest();
  });

  return {
    query,
    setQuery,
    filter,
    setFilter,
    selected,
    setSelected,
    counts,
    latest,
    visible,
    showLatest,
    rest,
    order,
  };
}

export type LauncherState = ReturnType<typeof createLauncherState>;
