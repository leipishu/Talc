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

/** 启动台的全部视图状态。逻辑留在组件之外，组件只负责画。 */
export function createLauncherState() {
  const [query, setQuery] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("all");
  const [selected, setSelected] = createSignal<string | null>(null);
  const [view, setViewSignal] = createSignal<LauncherView>(readView());
  const [editing, setEditing] = createSignal(false);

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
    view,
    setView,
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
