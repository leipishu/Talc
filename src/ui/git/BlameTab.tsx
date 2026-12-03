import { For, Show } from "solid-js";
import { t } from "../../i18n";
import { IconRefresh } from "../icons";
import type { Git } from "./useGit";

export function BlameTab(props: { git: Git }) {
  return (
    <>
      <div class="git-head">
        <span class="git-path" title={props.git.currentFile() ?? ""}>
          {props.git.currentFile() ?? "—"}
        </span>
        <button class="git-mini" title={t("git.refresh")} onClick={props.git.loadBlame}>
          <IconRefresh size={12} />
        </button>
      </div>
      <Show
        when={(props.git.blame() ?? []).length > 0}
        fallback={<p class="git-empty git-pad">{t("git.noBlame")}</p>}
      >
        <div class="git-scroll">
          <ul class="blame">
            <For each={props.git.blame() ?? []}>
              {(line) => (
                <li title={`${line.hash} · ${line.summary}`}>
                  <span class="blame__line">{line.line}</span>
                  <span class="blame__who">{line.author}</span>
                  <span class="blame__date">{line.date}</span>
                  <span class="blame__hash">{line.short}</span>
                  <span class="blame__text">{line.content.trim() || " "}</span>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
    </>
  );
}
