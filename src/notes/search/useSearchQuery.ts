import { createEffect, createSignal, on, onCleanup } from "solid-js";
import type { SearchResult } from "../../ipc/notes";
import * as api from "../index/api";
import { indexRev } from "../index/state";
import { workspace } from "../store/workspace";
import { markChecklist } from "../onboarding/checklistStore";

/** 搜索框的取数：防抖、丢弃过期响应、索引变了自动重查。 */

const EMPTY: SearchResult = { hits: [], total: 0, files: 0, truncated: false };
const DEBOUNCE_MS = 180;

export function useSearchQuery() {
  const [query, setQuery] = createSignal("");
  const [debounced, setDebounced] = createSignal("");
  const [result, setResult] = createSignal<SearchResult>(EMPTY);

  let request = 0;
  let timer: number | undefined;
  let refresh: number | undefined;

  const run = async (text: string): Promise<void> => {
    const root = workspace.vault;
    if (!root || !text.trim()) {
      setResult(EMPTY);
      return;
    }
    const id = ++request;
    try {
      const next = await api.search(root, text, 500);
      // 慢响应回来时用户可能已经改了查询：只认最后一次
      if (id === request) {
        setResult(next);
        if (next.total > 0) markChecklist("search");
      }
    } catch {
      if (id === request) setResult(EMPTY);
    }
  };

  // 输入即时查；索引变化（保存、外部改动）只安排一次延后重查。
  // 每一次自动保存都会让 revision +1，不防抖就等于"边写边全库搜"。
  createEffect(on(debounced, (text) => void run(text)));
  createEffect(
    on(
      indexRev,
      () => {
        if (!debounced().trim()) return;
        window.clearTimeout(refresh);
        refresh = window.setTimeout(() => void run(debounced()), 350);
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

  return { query, setQuery, debounced, result, push, run };
}
