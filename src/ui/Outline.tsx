import { For, Show } from "solid-js";
import { useMode } from "../app/modes/context";
import { splitFrontMatter } from "../doc/frontmatter";
import { t } from "../i18n";

interface Heading {
  level: number;
  title: string;
  line: number;
}

const ATX = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;

/** 只认真正的标题：跳过 front-matter、围栏代码块与缩进代码块。 */
function headings(source: string): Heading[] {
  const body = splitFrontMatter(source).body;
  const out: Heading[] = [];
  let fence: string | null = null;

  body.split("\n").forEach((line, index) => {
    const marker = FENCE.exec(line);
    if (marker) {
      const token = marker[1][0];
      if (fence === null) fence = token;
      else if (fence === token) fence = null;
      return;
    }
    if (fence !== null) return;
    // 四空格缩进是代码块，不是标题
    if (/^ {4,}/.test(line)) return;

    const match = ATX.exec(line);
    if (match) {
      out.push({ level: match[1].length, title: match[2].trim(), line: index });
    }
  });

  return out;
}

export function Outline() {
  const ctx = useMode();
  const items = () => headings(ctx.text());

  return (
    <Show when={items().length > 0} fallback={<p class="bl-empty">{t("outline.empty")}</p>}>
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
