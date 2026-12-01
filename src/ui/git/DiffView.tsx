import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";

export interface DiffLine {
  kind: "add" | "del" | "ctx" | "hunk" | "meta";
  text: string;
}

const MAX_LINES = 1500;

/** 把 unified diff 拆成可着色的行。
 *  只看首字符就够：`+++`/`---` 是文件头，要先于 `+`/`-` 判掉。 */
export function parseDiff(raw: string): DiffLine[] {
  const out: DiffLine[] = [];

  for (const line of raw.split("\n")) {
    if (out.length >= MAX_LINES) break;
    if (
      line.startsWith("diff --git") ||
      line.startsWith("index ") ||
      line.startsWith("--- ") ||
      line.startsWith("+++ ") ||
      line.startsWith("new file") ||
      line.startsWith("deleted file") ||
      line.startsWith("similarity index") ||
      line.startsWith("rename ")
    ) {
      out.push({ kind: "meta", text: line });
      continue;
    }
    if (line.startsWith("@@")) {
      out.push({ kind: "hunk", text: line });
      continue;
    }
    if (line.startsWith("+")) {
      out.push({ kind: "add", text: line.slice(1) });
      continue;
    }
    if (line.startsWith("-")) {
      out.push({ kind: "del", text: line.slice(1) });
      continue;
    }
    out.push({ kind: "ctx", text: line.replace(/^ /, "") });
  }

  return out;
}

export function DiffView(props: { raw: string; title: string; onBack: () => void }) {
  const lines = createMemo(() => parseDiff(props.raw));
  const counts = createMemo(() => {
    let add = 0;
    let del = 0;
    for (const line of lines()) {
      if (line.kind === "add") add++;
      else if (line.kind === "del") del++;
    }
    return { add, del };
  });

  return (
    <div class="diff">
      <div class="diff__head">
        <button class="diff__back" onClick={props.onBack} title={t("git.diff")}>
          ←
        </button>
        <span class="diff__title" title={props.title}>
          {props.title}
        </span>
        <span class="diff__stat">
          <span class="is-add">+{counts().add}</span>
          <span class="is-del">−{counts().del}</span>
        </span>
      </div>
      <Show
        when={lines().length > 0}
        fallback={<p class="git-empty diff__empty">{t("git.noDiff")}</p>}
      >
        <pre class="diff__body">
          <For each={lines()}>
            {(line) => (
              <span class={`diff__line is-${line.kind}`}>
                {line.text}
                {"\n"}
              </span>
            )}
          </For>
        </pre>
      </Show>
    </div>
  );
}
