import { createResource } from "solid-js";
import { gitRev } from "../../app/store";
import { gitStatus, isDesktop, listArticles } from "../../ipc";

/** 文章库的数据源：文章列表 + Git 变更，两者都跟着仓库根目录走。 */
export function useLibrary(root: () => string | null) {
  const [articles, { refetch }] = createResource(root, async (path) => {
    if (!isDesktop || !path) return [];
    try {
      return await listArticles(path);
    } catch {
      return [];
    }
  });

  const [status, { refetch: refetchStatus }] = createResource(
    () => [root(), gitRev()] as const,
    async ([path]) => {
      if (!isDesktop || !path) return null;
      try {
        return await gitStatus(path);
      } catch {
        return null;
      }
    },
  );

  return {
    articles,
    refetch,
    refetchStatus,
    changed: () => new Set((status()?.changes ?? []).map((change) => change.path)),
    drafts: () => (articles() ?? []).filter((article) => article.draft),
    published: () => (articles() ?? []).filter((article) => !article.draft),
  };
}
