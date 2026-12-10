import type { Article, Section } from "../../ipc";
import { ROW } from "./libraryRows";

/** 一个目录节点：标题、层级、直属文章。`dir` 为空串表示内容根下的散篇。 */
export interface DirNode {
  dir: string;
  depth: number;
  title: string;
  source: string | null;
  articles: Article[];
}

export type DirRow =
  | {
      kind: "dir";
      dir: string;
      title: string;
      source: string | null;
      depth: number;
      count: number;
      open: boolean;
    }
  | { kind: "article"; article: Article; depth: number };

/** 文章归到最深的那层分节；一层都不匹配的落到根组。
 *
 *  按最长前缀匹配，是因为 `content/posts` 与 `content/posts/series` 会同时命中，
 *  而 `series` 里的文章只该出现在 `series` 下面。 */
export function groupBySection(articles: Article[], sections: Section[]): DirNode[] {
  const buckets = new Map<string, Article[]>();
  for (const section of sections) buckets.set(section.dir, []);

  const root: Article[] = [];
  const dirs = sections.map((section) => section.dir).sort((a, b) => b.length - a.length);

  for (const article of articles) {
    const hit = dirs.find((dir) => article.path.startsWith(`${dir}/`));
    if (hit === undefined) root.push(article);
    else buckets.get(hit)?.push(article);
  }

  const nodes: DirNode[] = sections.map((section) => ({
    dir: section.dir,
    depth: section.depth,
    title: section.title,
    source: section.source,
    articles: buckets.get(section.dir) ?? [],
  }));

  if (root.length > 0) {
    nodes.unshift({ dir: "", depth: 0, title: "", source: null, articles: root });
  }
  return nodes;
}

/** 拍平成一列：目录行自己占一行，收起时连子目录一起隐藏。
 *
 *  子目录的可见性由「祖先是否都展开」决定，所以用一条按深度走的栈，
 *  而不是只看自己那一层——否则收起父目录，子目录会原地留下来。 */
export function flattenBySection(nodes: DirNode[], closed: Set<string>): DirRow[] {
  const out: DirRow[] = [];
  const openStack: boolean[] = [];

  for (const node of nodes) {
    const parentOpen = node.depth === 0 ? true : (openStack[node.depth - 1] ?? true);
    const open = parentOpen && !closed.has(node.dir);
    openStack[node.depth] = open;
    openStack.length = node.depth + 1;

    if (!parentOpen) continue;

    out.push({
      kind: "dir",
      dir: node.dir,
      title: node.title,
      source: node.source,
      depth: node.depth,
      count: node.articles.length,
      open,
    });
    if (!open) continue;
    for (const article of node.articles) {
      out.push({ kind: "article", article, depth: node.depth + 1 });
    }
  }
  return out;
}

/** 目录行与文章行共用同一个行高，虚拟滚动才能按固定步长换算。 */
export const DIR_ROW = ROW;
