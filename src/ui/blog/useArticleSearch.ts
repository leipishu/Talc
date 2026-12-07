import { createEffect, createSignal, on, onCleanup } from "solid-js";
import { fsRev } from "../../app/store";
import { isDesktop, searchArticles, type ArticleSearch } from "../../ipc";

/** 博客搜索的取数：防抖、丢弃过期响应、存盘之后自动重查。
 *
 *  搜索本身在 Rust 里扫文件（见 `talc-site::search_articles`），所以这里
 *  只做三件事：攒够停顿再发、只认最后一次响应、正文变了重发。 */

const EMPTY: ArticleSearch = { hits: [], total: 0, scanned: 0, truncated: false };
const DEBOUNCE_MS = 180;
/** 存盘会连续触发几次 fsRev（写入 + git 状态），合并成一次重查 */
const REFRESH_MS = 350;

export function useArticleSearch(root: () => string | null) {
  const [query, setQuery] = createSignal("");
  const [debounced, setDebounced] = createSignal("");
  const [result, setResult] = createSignal<ArticleSearch>(EMPTY);

  let request = 0;
  let timer: number | undefined;
  let refresh: number | undefined;

  const run = async (text: string): Promise<void> => {
    const dir = root();
    if (!isDesktop || !dir || !text.trim()) {
      setResult(EMPTY);
      return;
    }
    const id = ++request;
    try {
      const next = await searchArticles(dir, text);
      // 慢响应回来时用户可能已经改了查询：只认最后一次
      if (id === request) setResult(next);
    } catch {
      if (id === request) setResult(EMPTY);
    }
  };

  createEffect(on(debounced, (text) => void run(text)));

  createEffect(
    on(
      () => fsRev(),
      () => {
        if (!debounced().trim()) return;
        window.clearTimeout(refresh);
        refresh = window.setTimeout(() => void run(debounced()), REFRESH_MS);
      },
      { defer: true },
    ),
  );

  const push = (value: string): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => setDebounced(value), DEBOUNCE_MS);
  };

  onCleanup(() => {
    window.clearTimeout(timer);
    window.clearTimeout(refresh);
  });

  return { query, setQuery, debounced, result, push };
}
