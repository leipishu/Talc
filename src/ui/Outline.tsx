import { For, Show, createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { EditorView } from "@codemirror/view";
import { useMode } from "../app/modes/context";
import { activeView } from "../app/modes/store";
import { splitFrontMatter } from "../doc/frontmatter";
import { silentJump } from "../editor/silent";
import { t } from "../i18n";

interface Heading {
  level: number;
  title: string;
  line: number;
}

const ATX = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;
const INDENT = /^ {4,}/;

/** 只认真正的标题：跳过 front-matter、围栏代码块与缩进代码块。 */
function headings(source: string): Heading[] {
  const front = splitFrontMatter(source);
  const body = front.body;
  // 行号要换算成整篇文档里的行号，点击才能跳对位置
  const offset = front.present ? front.raw.split("\n").length - 1 : 0;
  const out: Heading[] = [];
  let fence: string | null = null;

  const lines = body.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const marker = FENCE.exec(line);
    if (marker) {
      const token = marker[1][0];
      if (fence === null) fence = token;
      else if (fence === token) fence = null;
      continue;
    }
    if (fence !== null) continue;
    // 四空格缩进是代码块，不是标题
    if (INDENT.test(line)) continue;

    const match = ATX.exec(line);
    if (match) {
      out.push({ level: match[1].length, title: match[2].trim(), line: offset + index });
    }
  }

  return out;
}

/** 输入停下来再重扫标题：正文每敲一个字都扫全文，长文里就是实打实的输入延迟。
 *  120ms 足够短，看上去仍然是"跟着打字在动"。 */
const DEBOUNCE_MS = 120;

/** 点击标题把光标送过去，并把它滚到视口顶部。
 *  带 silentJump：跳转不等于编辑，标题的 `##` 不该跟着露出来。 */
function jumpTo(line: number): void {
  const view = activeView();
  if (!view || line < 0 || line >= view.state.doc.lines) return;
  const target = view.state.doc.line(line + 1);
  view.dispatch({
    selection: { anchor: target.from },
    effects: EditorView.scrollIntoView(target.from, { y: "start", yMargin: 24 }),
    annotations: silentJump.of(true),
  });
  view.focus();
}

export function Outline() {
  const ctx = useMode();
  const [source, setSource] = createSignal(ctx.text());

  createEffect(
    on(
      () => ctx.text(),
      (next) => {
        const timer = window.setTimeout(() => setSource(next), DEBOUNCE_MS);
        onCleanup(() => window.clearTimeout(timer));
      },
      { defer: true },
    ),
  );

  const items = createMemo(() => headings(source()));

  return (
    <Show when={items().length > 0} fallback={<p class="empty-state">{t("outline.empty")}</p>}>
      <ul class="outline">
        <For each={items()}>
          {(item) => (
            <li
              style={{ "padding-left": `${(item.level - 1) * 12 + 8}px` }}
              title={item.title}
              onClick={() => jumpTo(item.line)}
            >
              {item.title}
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}
