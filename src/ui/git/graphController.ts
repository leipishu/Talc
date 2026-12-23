import { createSignal, type Accessor, type Setter } from "solid-js";
import { t } from "../../i18n";
import {
  gitCommitDetail,
  gitGraph,
  type CommitDetail,
  type GraphPage,
  type GraphRow,
} from "../../ipc";
import { reportFailure } from "./actions/sheets";
import type { Git } from "./useGit";

export const GRAPH_PAGE = 150;

/** 提交图视图的状态：全部放在一个上下文对象里，读写函数都是模块级纯逻辑。 */
export interface GraphCtx {
  git: Git;
  scope: Accessor<string>;
  setScope: Setter<string>;
  search: Accessor<string>;
  setSearch: Setter<string>;
  rows: Accessor<GraphRow[]>;
  setRows: Setter<GraphRow[]>;
  next: Accessor<number | null>;
  setNext: Setter<number | null>;
  truncated: Accessor<boolean>;
  setTruncated: Setter<boolean>;
  loading: Accessor<boolean>;
  setLoading: Setter<boolean>;
  selected: Accessor<string | null>;
  setSelected: Setter<string | null>;
  detail: Accessor<CommitDetail | null>;
  setDetail: Setter<CommitDetail | null>;
  scrollTop: Accessor<number>;
  setScrollTop: Setter<number>;
  /** 请求序号：切换范围或刷新后，旧请求的结果直接丢弃 */
  token: { current: number };
}

export function createGraphCtx(git: Git): GraphCtx {
  const [scope, setScope] = createSignal("all");
  const [search, setSearch] = createSignal("");
  const [rows, setRows] = createSignal<GraphRow[]>([]);
  const [next, setNext] = createSignal<number | null>(null);
  const [truncated, setTruncated] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [selected, setSelected] = createSignal<string | null>(null);
  const [detail, setDetail] = createSignal<CommitDetail | null>(null);
  const [scrollTop, setScrollTop] = createSignal(0);
  const token = { current: 0 };
  return {
    git,
    scope,
    setScope,
    search,
    setSearch,
    rows,
    setRows,
    next,
    setNext,
    truncated,
    setTruncated,
    loading,
    setLoading,
    selected,
    setSelected,
    detail,
    setDetail,
    scrollTop,
    setScrollTop,
    token,
  };
}

/** 范围下拉的值 → 后端查询：`all` / `head` / `branch:main` / `remote:origin/main` / `tag:v1`。 */
export function parseScope(value: string): { scope: string; name: string | null } {
  if (value.startsWith("branch:")) return { scope: "branch", name: value.slice(7) };
  if (value.startsWith("remote:")) return { scope: "branch", name: value.slice(7) };
  if (value.startsWith("tag:")) return { scope: "tag", name: value.slice(4) };
  return { scope: value, name: null };
}

export interface ScopeOption {
  value: string;
  label: string;
}

export function scopeOptions(git: Git): ScopeOption[] {
  const options: ScopeOption[] = [
    { value: "all", label: t("git.graphAll") },
    { value: "head", label: t("git.graphHead") },
  ];
  for (const item of git.branches()) {
    if (item.kind === "local") options.push({ value: `branch:${item.name}`, label: item.name });
    else if (item.kind === "remote") {
      options.push({ value: `remote:${item.name}`, label: item.name });
    } else options.push({ value: `tag:${item.name}`, label: `tag: ${item.name}` });
  }
  return options;
}

async function fetchPage(dir: string, value: string, offset: number): Promise<GraphPage> {
  const { scope, name } = parseScope(value);
  return gitGraph(dir, { scope, name, base: null, offset, limit: GRAPH_PAGE });
}

export async function loadFirst(ctx: GraphCtx): Promise<void> {
  const dir = ctx.git.root();
  const ticket = ++ctx.token.current;
  if (!dir) {
    ctx.setRows([]);
    ctx.setNext(null);
    return;
  }
  ctx.setLoading(true);
  try {
    const page = await fetchPage(dir, ctx.scope(), 0);
    if (ticket !== ctx.token.current) return;
    ctx.setRows(page.rows);
    ctx.setNext(page.next_offset);
    ctx.setTruncated(page.truncated);
  } catch (error) {
    if (ticket === ctx.token.current) reportFailure(error);
  } finally {
    if (ticket === ctx.token.current) ctx.setLoading(false);
  }
}

export async function loadMore(ctx: GraphCtx): Promise<void> {
  const dir = ctx.git.root();
  const offset = ctx.next();
  if (!dir || offset === null || ctx.loading()) return;
  const ticket = ctx.token.current;
  ctx.setLoading(true);
  try {
    const page = await fetchPage(dir, ctx.scope(), offset);
    if (ticket !== ctx.token.current) return;
    ctx.setRows((previous) => [...previous, ...page.rows]);
    ctx.setNext(page.next_offset);
    ctx.setTruncated(page.truncated);
  } catch (error) {
    reportFailure(error);
  } finally {
    if (ticket === ctx.token.current) ctx.setLoading(false);
  }
}

export function selectRow(ctx: GraphCtx, hash: string): void {
  const dir = ctx.git.root();
  ctx.setSelected(hash);
  ctx.setDetail(null);
  if (!dir) return;
  void gitCommitDetail(dir, hash)
    .then((value) => {
      if (ctx.selected() === hash) ctx.setDetail(value);
    })
    .catch(reportFailure);
}

export function changeScope(ctx: GraphCtx, value: string): void {
  ctx.setScope(value);
  ctx.setScrollTop(0);
}

/** 搜索只过滤已加载的行：主题、作者、短哈希与引用名。 */
export function filterRows(rows: GraphRow[], query: string): GraphRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter((row) => {
    const commit = row.commit;
    return (
      commit.subject.toLowerCase().includes(needle) ||
      commit.author.toLowerCase().includes(needle) ||
      commit.short.toLowerCase().includes(needle) ||
      commit.labels.some((label) => label.name.toLowerCase().includes(needle))
    );
  });
}
