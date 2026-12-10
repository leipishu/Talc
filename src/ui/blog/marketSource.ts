/** 主题来源：GitHub 的仓库搜索。
 *
 *  应用里不存任何清单——每个框架一个 topic，按 star 排序、分页取。
 *  GitHub 没有「下载量」字段，star 是它的实际替代品。
 *
 *  未鉴权的搜索接口是 10 次/分钟，所以每页结果缓存 24 小时：
 *  翻回看过的页不该再打一次接口。 */

export interface MarketTheme {
  id: string;
  name: string;
  repo: string;
  demo: string | null;
  license: string;
  summary: string;
  target: string;
  preview: string | null;
  stars: number;
}

export interface MarketPage {
  items: MarketTheme[];
  total: number;
}

interface GhRepo {
  full_name: string;
  name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  stargazers_count: number;
  license: { spdx_id: string | null } | null;
}

export interface Cache {
  at: number;
  items: MarketTheme[];
  total: number;
  page: number;
}

/** 一页多少条。30 条在 4 列网格下是 8 行左右，翻页不费劲。 */
export const PAGE_SIZE = 30;
/** GitHub 搜索最多翻到 1000 条，按页宽换算成页数上限。 */
export const MAX_PAGE = Math.floor(1000 / PAGE_SIZE);
export const TTL = 24 * 60 * 60 * 1000;

const TOPICS: Record<string, string> = {
  hugo: "hugo-theme",
  hexo: "hexo-theme",
  docusaurus: "docusaurus-theme",
  astro: "astro-theme",
};

/** 这个框架有没有主题生态。没有就返回空串，界面据此整块不显示。 */
export function topicOf(framework: string): string {
  return TOPICS[framework] ?? "";
}

/** 两种来源：
 *  - `topic`：仓库自己打了 `<fw>-theme` 标签，最精确，和 GitHub 页面的数字一致；
 *  - `extra`：只打了 `<fw>` 标签、但名称里带 theme 的仓库——补上漏掉标签的那些。
 *
 *  不做「两者合并」：GitHub 搜索不支持 OR，合并只能各拉一份再排，
 *  分页顺序会乱，每翻一页还要双倍消耗配额。 */
export type Source = "topic" | "extra";

export function queryOf(topic: string, source: Source, term: string): string {
  const base =
    source === "topic" ? `topic:${topic}` : `topic:${topic.replace(/-theme$/, "")} theme in:name`;
  const needle = term.trim();
  return needle ? `${base} ${needle}` : base;
}

/** 搜索词进缓存键：同一个 topic 下，「next」和「fluid」是两份结果。 */
function hash(text: string): string {
  let value = 0;
  for (const ch of text) value = (value * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(value).toString(36);
}

function cacheKey(topic: string, page: number, term: string, source: Source): string {
  return `talc.market.v5.${topic}.${source}.${page}.${hash(term)}`;
}

export function readCache(topic: string, page: number, term: string, source: Source): Cache | null {
  try {
    const raw = localStorage.getItem(cacheKey(topic, page, term, source));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Cache;
    return Array.isArray(parsed.items) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCache(topic: string, term: string, source: Source, cache: Cache): void {
  try {
    localStorage.setItem(cacheKey(topic, cache.page, term, source), JSON.stringify(cache));
  } catch {
    // 存不下就算了，下次重新取
  }
}

function toTheme(repo: GhRepo): MarketTheme | null {
  // 目录名要能安全落盘：只接受字母数字和 - _ .
  if (!/^[A-Za-z0-9._-]+$/.test(repo.name)) return null;
  return {
    id: repo.full_name,
    name: repo.name,
    repo: repo.html_url,
    demo: repo.homepage?.startsWith("http") ? repo.homepage : null,
    license: repo.license?.spdx_id ?? "—",
    summary: repo.description ?? "",
    target: `themes/${repo.name}`,
    preview: `https://opengraph.githubassets.com/1/${repo.full_name}`,
    stars: repo.stargazers_count,
  };
}

/// 搜索走 GitHub 本身，不是在已加载的那一页里过滤：
/// `q=topic:hexo-theme next` 是服务端搜，命中多少就返回多少，页数按真实结果算。
export async function fetchPage(
  topic: string,
  page: number,
  term: string,
  source: Source,
): Promise<MarketPage> {
  const query = queryOf(topic, source, term);
  const url =
    `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}` +
    `&sort=stars&order=desc&per_page=${PAGE_SIZE}&page=${page}`;
  const response = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(response.status === 403 ? "rate_limited" : "http");

  const data = (await response.json()) as { items?: GhRepo[]; total_count?: number };
  return {
    items: (data.items ?? []).map(toTheme).filter((item): item is MarketTheme => !!item),
    total: data.total_count ?? 0,
  };
}
