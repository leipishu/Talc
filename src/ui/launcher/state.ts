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

/** 启动台的三个独立页面：主页概览、工作区列表+详情、写作记录。 */
export type LauncherPage = "home" | "workspaces" | "journal";

function countEntries(list: WorkspaceEntry[]): Record<Filter, number> {
  const out: Record<Filter, number> = {
    all: list.length,
    blog: 0,
    notes: 0,
    simple: 0,
    pinned: 0,
  };
  for (const entry of list) {
    out[entry.mode] += 1;
    if (entry.pinned) out.pinned += 1;
  }
  return out;
}

/** 启动台的全部页面状态。逻辑留在组件之外，组件只负责画。 */
export function createLauncherState() {
  const [page, setPage] = createSignal<LauncherPage>("home");
  const [query, setQuery] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("all");
  const [selected, setSelected] = createSignal<string | null>(null);

  const clearFilters = () => {
    setQuery("");
    setFilter("all");
    setSelected(null);
  };

  const counts = createMemo(() => countEntries(workspaces()));
  const latest = createMemo(() => latestOf(workspaces()));
  const sorted = createMemo(() => [...workspaces()].sort(compareEntries));

  /** 工作区页：受筛选与搜索共同约束。 */
  const visible = createMemo(() => filterEntries(sorted(), query(), filter()));
  const showLatest = createMemo(() => isLatestVisible(latest(), filter()) && !query().trim());
  const rest = createMemo(() => excludeLatest(visible(), latest(), showLatest()));
  const order = createMemo(() => {
    const last = latest();
    return showLatest() && last ? [last, ...rest()] : rest();
  });

  /** 主页：不套用工作区页的筛选，只受搜索影响；继续写置顶。 */
  const homeVisible = createMemo(() => filterEntries(sorted(), query(), "all"));
  const homeShowLatest = createMemo(() => Boolean(latest()) && !query().trim());
  const homeRest = createMemo(() => excludeLatest(homeVisible(), latest(), homeShowLatest()));
  const homeOrder = createMemo(() => {
    const last = latest();
    return homeShowLatest() && last ? [last, ...homeRest()] : homeRest();
  });

  /** 键盘导航与 Enter 打开只认当前页面的列表。 */
  const currentOrder = createMemo(() => {
    if (page() === "home") return homeOrder();
    if (page() === "workspaces") return order();
    return [];
  });

  return {
    page,
    setPage,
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
    homeOrder,
    currentOrder,
  };
}

export type LauncherState = ReturnType<typeof createLauncherState>;
