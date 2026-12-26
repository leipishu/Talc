import { createEffect, createSignal, on } from "solid-js";
import { openPath } from "../links/open";
import { SearchResults } from "./SearchResults";
import { SearchToolbar } from "./SearchToolbar";
import { searchSeed } from "./seed";
import { useReplace } from "./useReplace";
import { useSearchQuery } from "./useSearchQuery";
import { isImeKey } from "../../app/ime";

/** 全局搜索（Ctrl+Shift+F）。
 *
 *  查询语法由 `talc-index` 解析，前端只负责分组展示、键盘上下选、回车跳转，
 *  以及"替换前先看清会动几个文件几处"。 */
export function SearchView() {
  const search = useSearchQuery();
  const replace = useReplace(search.debounced, search.result, () => search.run(search.debounced()));
  const [active, setActive] = createSignal(0);

  // 点标签面板里的标签 → 这里直接搜它
  createEffect(
    on(searchSeed, (seed) => {
      if (!seed) return;
      search.setQuery(seed);
      search.push(seed);
      setActive(0);
    }),
  );

  const onKeyDown = (event: KeyboardEvent): void => {
    if (isImeKey(event)) return;
    const count = search.result().hits.length;
    if (event.key === "ArrowDown" && count > 0) {
      event.preventDefault();
      setActive((active() + 1) % count);
    } else if (event.key === "ArrowUp" && count > 0) {
      event.preventDefault();
      setActive((active() - 1 + count) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const hit = search.result().hits[active()];
      if (hit) void openPath(hit.path, hit.line);
    }
  };

  return (
    <div class="nsearch">
      <SearchToolbar
        query={search.query()}
        onQuery={(value) => {
          search.setQuery(value);
          search.push(value);
        }}
        onKeyDown={onKeyDown}
        replace={replace}
        result={search.result()}
        debounced={search.debounced()}
      />
      <SearchResults
        result={search.result()}
        empty={search.debounced().trim().length > 0}
        active={active()}
        onHover={setActive}
        onPick={(hit) => void openPath(hit.path, hit.line)}
      />
    </div>
  );
}
