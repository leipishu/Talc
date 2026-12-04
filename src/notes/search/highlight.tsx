import { For, Show } from "solid-js";
import type { Span } from "../../ipc/notes";

/** 命中高亮。`spans` 是 UTF-16 列偏移，正好与 JS 字符串下标一致，
 *  所以中文和 emoji 都不会切错位置。 */
export function Highlight(props: { text: string; spans: Span[] }) {
  const parts = (): { text: string; hit: boolean }[] => {
    const out: { text: string; hit: boolean }[] = [];
    let cursor = 0;
    for (const span of props.spans) {
      const start = Math.max(span.start, cursor);
      const end = Math.min(span.end, props.text.length);
      if (end <= start) continue;
      if (start > cursor) out.push({ text: props.text.slice(cursor, start), hit: false });
      out.push({ text: props.text.slice(start, end), hit: true });
      cursor = end;
    }
    if (cursor < props.text.length) out.push({ text: props.text.slice(cursor), hit: false });
    return out;
  };

  return (
    <span>
      <For each={parts()}>
        {(part) => (
          <Show when={part.hit} fallback={<>{part.text}</>}>
            <mark class="nsearch__mark">{part.text}</mark>
          </Show>
        )}
      </For>
    </span>
  );
}
