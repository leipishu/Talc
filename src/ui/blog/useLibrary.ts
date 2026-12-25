import { createMemo, createResource } from "solid-js";
import { gitStatusOf, refreshGitStatus } from "../../app/gitState";
import { fsRev } from "../../app/store";
import { isDesktop, listArticles, listSections } from "../../ipc";
import { orderLocalePairs } from "../../app/locale";

/** 文章库的数据源：文章列表 + Git 变更，两者都跟着仓库根目录走。
 *
 *  派生列表全部走 memo：以前每次渲染都重新 filter 一遍，文章一多，
 *  一个无关的信号（切标签、光标移动）就能让整库重算好几遍。
 *
 *  Git 状态不再自己取：侧栏脚注与变更面板用的是同一份，存一次盘只跑一次
 *  `git status`，而不是三处各跑一次。 */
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

  // 分节与文章同源：同一份 fsRev 触发，目录标题改了也会跟着刷新。
  const [sections] = createResource(
    () => [root(), fsRev()] as const,
    async ([path]) => {
      if (!isDesktop || !path) return [];
      try {
        return await listSections(path);
      } catch {
        return [];
      }
    },
  );

  const status = () => gitStatusOf();

  const changed = createMemo(() => new Set((status()?.changes ?? []).map((change) => change.path)));

  // 同一篇的中英文版本排在一起，列表里不会隔着十几条标题各看各的
  const ordered = createMemo(() => orderLocalePairs(articles() ?? []));

  // 旧数据可能没有 kind 字段，按文章处理，避免整库消失
  const posts = createMemo(() =>
    ordered().filter((article) => (article.kind ?? "post") === "post"),
  );
  const drafts = createMemo(() => posts().filter((article) => article.draft));
  const published = createMemo(() => posts().filter((article) => !article.draft));
  const pages = createMemo(() => ordered().filter((article) => article.kind === "page"));
  const meta = createMemo(() => ordered().filter((article) => article.kind === "meta"));

  return {
    articles,
    sections,
    refetch,
    refetchStatus: refreshGitStatus,
    changed,
    drafts,
    published,
    pages,
    meta,
  };
}
