import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import type { SearchHit, SearchResult } from "../../ipc/notes";
import { Highlight } from "./highlight";

/** 一条命中：行号 + 高亮行文。只有筛选条件时没有行文，用标题占位。 */
function HitRow(props: {
  hit: SearchHit;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  return (
    <button
      class="nsearch__hit"
      classList={{ "is-on": props.active }}
      onMouseEnter={props.onHover}
      onClick={props.onPick}
    >
      <span class="nsearch__line">{props.hit.line}</span>
      <span class="nsearch__text">
        <Show
          when={props.hit.text}
          fallback={<span class="nsearch__muted">{props.hit.title}</span>}
        >
          <Highlight text={props.hit.text} spans={props.hit.spans} />
        </Show>
      </span>
    </button>
  );
}

/** 结果区：按文件分组、命中高亮、当前项跟随键盘。 */
export function SearchResults(props: {
  result: SearchResult;
  active: number;
  /** 查询为空时不显示"没有匹配"——那不是"搜不到"，只是还没开始搜 */
  empty: boolean;
  onHover: (index: number) => void;
  onPick: (hit: SearchHit) => void;
}) {
  const flat = createMemo(() => props.result.hits);
  const positions = createMemo(() => {
    const map = new Map<SearchHit, number>();
    flat().forEach((hit, index) => map.set(hit, index));
    return map;
  });
  const groups = createMemo(() => {
    const map = new Map<string, SearchHit[]>();
    for (const hit of flat()) {
      const bucket = map.get(hit.path);
      if (bucket) bucket.push(hit);
      else map.set(hit.path, [hit]);
    }
    return [...map.entries()];
  });

  return (
    <div class="nsearch__list">
      <For each={groups()}>
        {(entry) => {
          const [path, hits] = entry;
          return (
            <section class="nsearch__file">
              <header class="nsearch__filehead" title={path}>
                <span class="nsearch__filename">{hits[0]?.title ?? path}</span>
                <span class="nsearch__path">{path}</span>
              </header>
              <For each={hits}>
                {(hit) => (
                  <HitRow
                    hit={hit}
                    active={positions().get(hit) === props.active}
                    onHover={() => props.onHover(positions().get(hit) ?? 0)}
                    onPick={() => props.onPick(hit)}
                  />
                )}
              </For>
            </section>
          );
        }}
      </For>

      <Show when={props.empty && props.result.hits.length === 0}>
        <p class="nsearch__empty">{t("notes.search.empty")}</p>
      </Show>
    </div>
  );
}
