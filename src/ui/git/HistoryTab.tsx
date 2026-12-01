import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { Git } from "./useGit";

export function HistoryTab(props: { git: Git }) {
  return (
    <Show
      when={(props.git.history() ?? []).length > 0}
      fallback={<p class="bl-empty">{t("git.historyEmpty")}</p>}
    >
      <ul class="git-history">
        <For each={props.git.history() ?? []}>
          {(commit) => (
            <li>
              <button
                class="git-commit"
                title={commit.hash}
                onClick={() => props.git.showDiff("", false, commit.hash)}
              >
                <span class="git-history__subject">{commit.subject}</span>
                <span class="git-history__meta">
                  {commit.short} · {commit.author} · {commit.date}
                </span>
              </button>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}
