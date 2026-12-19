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
import { readTableMode, writeTableMode, type TableMode } from "./tableMode";

export type { TableMode } from "./tableMode";

export type LauncherView = "cards" | "minimal";

const VIEW_KEY = "talc.launcher.view";

/** 默认卡片：一屏能看清每个仓库的样子；列表留给「仓库很多、只想找名字」的时候。 */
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
  const [tableMode, setTableMode] = createSignal<TableMode>(readTableMode());
  const [editing, setEditing] = createSignal(false);

  const setTable = (next: TableMode) => {
    setTableMode(next);
    writeTableMode(next);
  };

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
    tableMode,
    setTable,
    editing,
    setEditing,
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
