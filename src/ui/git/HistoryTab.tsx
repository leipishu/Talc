import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import type { Commit } from "../../ipc";
import type { Git } from "./useGit";
import { Button } from "../kit/core/Button";

interface Day {
  date: string;
  commits: Commit[];
}

/** `%D` 是逗号分隔的装饰串：`HEAD -> main, origin/main, tag: v1`。 */
function badges(refs: string): string[] {
  if (!refs) return [];
  return refs
    .split(", ")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => (item.startsWith("HEAD -> ") ? item.slice(8) : item))
    .filter((item, index, all) => all.indexOf(item) === index)
    .slice(0, 3);
}

function CommitRow(props: { commit: Commit; onOpen: (commit: Commit) => void }) {
  return (
    <li>
      <button
        class="git-commit"
        title={props.commit.hash}
        onClick={() => props.onOpen(props.commit)}
      >
        <span class="git-history__subject">{props.commit.subject}</span>
        <span class="git-history__meta">
          <span class="git-history__hash">{props.commit.short}</span>
          <span class="git-history__author">{props.commit.author}</span>
          <For each={badges(props.commit.refs)}>
            {(badge) => <span class="git-badge">{badge}</span>}
          </For>
        </span>
      </button>
    </li>
  );
}

function DayGroup(props: { day: Day; onOpen: (commit: Commit) => void }) {
  return (
    <>
      <div class="git-day">{props.day.date}</div>
      <ul class="git-history">
        <For each={props.day.commits}>
          {(commit) => <CommitRow commit={commit} onOpen={props.onOpen} />}
        </For>
      </ul>
    </>
  );
}

/** 底部：还能翻页就给按钮，翻完了就说一句。 */
function LogFoot(props: { git: Git }) {
  return (
    <div class="git-more">
      <Show
        when={!props.git.exhausted()}
        fallback={<span class="git-more__done">{t("git.endOfLog")}</span>}
      >
        <Show
          when={!props.git.more()}
          fallback={<span class="git-more__busy">{t("git.loading")}</span>}
        >
          <Button size="sm" appearance="ghost" onClick={() => void props.git.loadMore()}>
            {t("git.loadMore")}
          </Button>
        </Show>
      </Show>
    </div>
  );
}

export function HistoryTab(props: { git: Git }) {
  const days = createMemo<Day[]>(() => {
    const out: Day[] = [];
    for (const commit of props.git.log()) {
      const last = out[out.length - 1];
      if (last && last.date === commit.date) last.commits.push(commit);
      else out.push({ date: commit.date, commits: [commit] });
    }
    return out;
  });

  const onScroll = (event: { currentTarget: HTMLDivElement }) => {
    const el = event.currentTarget;
    // 提前两屏预取，滚动到底时下一页已经在路上了
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 320) void props.git.loadMore();
  };

  return (
    <Show
      when={days().length > 0}
      fallback={<p class="git-empty git-pad">{t("git.historyEmpty")}</p>}
    >
      <div class="git-scroll" onScroll={onScroll}>
        <For each={days()}>{(day) => <DayGroup day={day} onOpen={props.git.openCommit} />}</For>
        <LogFoot git={props.git} />
      </div>
    </Show>
  );
}
