import {
  gitSnapshot,
  isDesktop,
  listArticles,
  type Article,
  type Commit,
  type RepoStatus,
} from "../../ipc";
import type { GraphData, NoteBrief } from "../../ipc/notes";
import { notesGraph, notesMeta } from "../../ipc/notesPreview";

export interface NotesInsights {
  notes: NoteBrief[];
  graph: GraphData | null;
  error: boolean;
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
  return { notes: demo.demoBriefs(), graph: demo.demoGraph({}), error: false };
}

/** 一次交互取回工作区详情需要的数据；单项失败不拖垮其余区块。 */
export async function loadNotesInsights(root: string): Promise<NotesInsights> {
  if (!isDesktop) {
    if (import.meta.env.DEV && root === "demo://vault") return demoNotes();
    return { notes: [], graph: null, error: false };
  }
  const [notes, graphData] = await Promise.allSettled([notesMeta(root), notesGraph(root)]);
  return {
    notes: notes.status === "fulfilled" ? notes.value : [],
    graph: graphData.status === "fulfilled" ? graphData.value : null,
    error: notes.status === "rejected",
  };
}

export async function loadBlogInsights(root: string): Promise<BlogInsights> {
  if (!isDesktop) {
    return { articles: [], commits: [], status: null, available: false, error: false };
  }
  const [articles, snapshot] = await Promise.allSettled([
    listArticles(root),
    gitSnapshot(root, 90),
  ]);
  return {
    articles: articles.status === "fulfilled" ? articles.value : [],
    commits: snapshot.status === "fulfilled" ? snapshot.value.log : [],
    status: snapshot.status === "fulfilled" ? snapshot.value.status : null,
    available: true,
    error: articles.status === "rejected",
  };
}
