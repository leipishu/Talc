import { createResource } from "solid-js";
import { fsRev, gitRev } from "../../app/store";
import { gitStatus, isDesktop, listArticles } from "../../ipc";

/** 文章库的数据源：文章列表 + Git 变更，两者都跟着仓库根目录走。 */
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

  // 旧数据可能没有 kind 字段，按文章处理，避免整库消失
  const of = (kind: "post" | "page" | "meta") =>
    (articles() ?? []).filter((article) => (article.kind ?? "post") === kind);

  return {
    articles,
    refetch,
    refetchStatus,
    changed: () => new Set((status()?.changes ?? []).map((change) => change.path)),
    drafts: () => of("post").filter((article) => article.draft),
    published: () => of("post").filter((article) => !article.draft),
    pages: () => of("page"),
    meta: () => of("meta"),
  };
}
