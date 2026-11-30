import { For, Show } from "solid-js";
import { useMode } from "../app/modes/context";

interface Heading {
  level: number;
  title: string;
}

function headings(src: string): Heading[] {
  const out: Heading[] = [];
  for (const line of src.split("\n")) {
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (match) out.push({ level: match[1].length, title: match[2].trim() });
  }
  return out;
}

export function Outline() {
  const ctx = useMode();
  const items = () => headings(ctx.text());

  return (
    <Show when={items().length > 0} fallback={<p class="bl-empty">这一篇还没有标题。</p>}>
      <ul class="outline">
        <For each={items()}>
          {(item) => (
            <li style={{ "padding-left": `${(item.level - 1) * 12 + 8}px` }}>{item.title}</li>
          )}
        </For>
      </ul>
    </Show>
  );
}
