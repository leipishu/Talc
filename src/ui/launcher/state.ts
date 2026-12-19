import { createMemo, createSignal } from "solid-js";
import { workspaces, type WorkspaceEntry } from "../../app/workspaces";
import {
  compareEntries,
  excludeLatest,
  filterEntries,
  isLatestVisible,
  latestOf,
  type Filter,
} from "./data";
export type LauncherView = "cards" | "minimal";

const VIEW_KEY = "talc.launcher.view";

/** 工作台是默认视图；老版本的 "list" 仍映射到已保留的专注视图。 */
function readView(): LauncherView {
  try {
    const saved = window.localStorage.getItem(VIEW_KEY);
    return saved === "minimal" || saved === "list" ? "minimal" : "cards";
  } catch {
    return "cards";
  }
}

function countEntries(list: WorkspaceEntry[]): Record<Filter, number> {
  const out: Record<Filter, number> = {
    all: list.length,
    blog: 0,
    notes: 0,
    simple: 0,
    pinned: 0,
    writing: 0,
  };
  for (const entry of list) {
    out[entry.mode] += 1;
    if (entry.pinned) out.pinned += 1;
  }
  return out;
}

/** 启动台的全部视图状态。逻辑留在组件之外，组件只负责画。 */
export function createLauncherState() {
  const [query, setQuery] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("all");
  const [selected, setSelected] = createSignal<string | null>(null);
  const [view, setViewSignal] = createSignal<LauncherView>(readView());

  const setView = (next: LauncherView) => {
    setViewSignal(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // 配额不足时只影响本次会话
    }
  };

  const clearFilters = () => {
    setQuery("");
    setFilter("all");
    setSelected(null);
  };

  const counts = createMemo(() => countEntries(workspaces()));

  const latest = createMemo(() => latestOf(workspaces()));
  const sorted = createMemo(() => [...workspaces()].sort(compareEntries));
  const visible = createMemo(() => filterEntries(sorted(), query(), filter()));
  const showLatest = createMemo(() => isLatestVisible(latest(), filter()) && !query().trim());
  const rest = createMemo(() => excludeLatest(visible(), latest(), showLatest()));
  const order = createMemo(() => {
    const last = latest();
    return showLatest() && last ? [last, ...rest()] : rest();
  });

  return {
    view,
    setView,
    clearFilters,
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
