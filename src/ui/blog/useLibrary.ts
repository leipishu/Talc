import { createMemo, createResource } from "solid-js";
import { fsRev, gitRev } from "../../app/store";
import { gitStatus, isDesktop, listArticles } from "../../ipc";

/** 文章库的数据源：文章列表 + Git 变更，两者都跟着仓库根目录走。
 *
 *  派生列表全部走 memo：以前每次渲染都重新 filter 一遍，文章一多，
 *  一个无关的信号（切标签、光标移动）就能让整库重算好几遍。 */
export function useLibrary(root: () => string | null) {
  const [articles, { refetch }] = createResource(
    () => [root(), fsRev()] as const,
    async ([path]) => {
      if (!isDesktop || !path) return [];
      try {
        return await listArticles(path);
      } catch {
        return [];
      }
    },
  );

  const [status, { refetch: refetchStatus }] = createResource(
    () => [root(), gitRev(), fsRev()] as const,
    async ([path]) => {
      if (!isDesktop || !path) return null;
      try {
        return await gitStatus(path);
      } catch {
        return null;
      }
    },
  );

  const changed = createMemo(() => new Set((status()?.changes ?? []).map((change) => change.path)));

  // 旧数据可能没有 kind 字段，按文章处理，避免整库消失
  const posts = createMemo(() =>
    (articles() ?? []).filter((article) => (article.kind ?? "post") === "post"),
  );
  const drafts = createMemo(() => posts().filter((article) => article.draft));
  const published = createMemo(() => posts().filter((article) => !article.draft));
  const pages = createMemo(() => (articles() ?? []).filter((article) => article.kind === "page"));
  const meta = createMemo(() => (articles() ?? []).filter((article) => article.kind === "meta"));

  return {
    articles,
    refetch,
    refetchStatus,
    changed,
    drafts,
    published,
    pages,
    meta,
  };
}
