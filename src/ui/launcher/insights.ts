import {
  gitLog,
  gitSnapshot,
  isDesktop,
  listArticles,
  type Article,
  type Commit,
  type RepoStatus,
} from "../../ipc";
import type { GraphData, NoteBrief } from "../../ipc/notes";
import { notesGraph, notesMeta } from "../../ipc/notesPreview";

export const COMMIT_PAGE = 60;

export interface NotesInsights {
  notes: NoteBrief[];
  error: boolean;
}

export interface GraphFilterState {
  tag: string;
  search: string;
  orphans: boolean;
  unresolved: boolean;
  focus: string | null;
  depth: number;
}

export interface BlogInsights {
  articles: Article[];
  commits: Commit[];
  status: RepoStatus | null;
  available: boolean;
  error: boolean;
}

/** 浏览器开发环境没有索引进程；示例库在 DEV 下取内存数据，生产构建整段摇掉。 */
async function demoNotes(): Promise<NotesInsights> {
  const demo = await import("../../notes/index/demo");
  return { notes: demo.demoBriefs(), error: false };
}

/** 一次交互取回工作区详情需要的数据；单项失败不拖垮其余区块。 */
export async function loadNotesInsights(root: string): Promise<NotesInsights> {
  if (!isDesktop) {
    if (import.meta.env.DEV && root === "demo://vault") return demoNotes();
    return { notes: [], error: false };
  }
  try {
    return { notes: await notesMeta(root), error: false };
  } catch {
    return { notes: [], error: true };
  }
}

/** 图谱按筛选条件取数：过滤与局部跳数都在 Rust 侧算，前端不做"先拿全图再过滤"。 */
export async function loadNotesGraph(
  root: string,
  filter: GraphFilterState,
): Promise<GraphData | null> {
  const query = {
    tag: filter.tag.trim() || null,
    search: filter.search.trim() || null,
    focus: filter.focus,
    depth: filter.focus ? filter.depth : 0,
    orphans: filter.orphans,
    unresolved: filter.unresolved,
  };
  if (!isDesktop) {
    if (import.meta.env.DEV && root === "demo://vault") {
      const demo = await import("../../notes/index/demo");
      return demo.demoGraph(query);
    }
    return null;
  }
  try {
    return await notesGraph(root, query);
  } catch {
    return null;
  }
}

export async function loadBlogInsights(root: string): Promise<BlogInsights> {
  if (!isDesktop) {
    return { articles: [], commits: [], status: null, available: false, error: false };
  }
  const [articles, snapshot] = await Promise.allSettled([
    listArticles(root),
    gitSnapshot(root, COMMIT_PAGE),
  ]);
  return {
    articles: articles.status === "fulfilled" ? articles.value : [],
    commits: snapshot.status === "fulfilled" ? snapshot.value.log : [],
    status: snapshot.status === "fulfilled" ? snapshot.value.status : null,
    available: true,
    error: articles.status === "rejected",
  };
}

/** 提交历史分页：滚动/点「加载更多」时按同样页大小往后取。 */
export async function loadMoreCommits(root: string, skip: number): Promise<Commit[]> {
  if (!isDesktop) return [];
  try {
    return await gitLog(root, COMMIT_PAGE, skip);
  } catch {
    return [];
  }
}
