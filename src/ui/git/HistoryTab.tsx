import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import type { Commit } from "../../ipc";
import { Button } from "../kit/core/Button";
import type { Git } from "./useGit";

interface Day {
  date: string;
  commits: Commit[];
}

/** 提交上的引用徽章：优先后端给的结构化标签，旧数据回落解析 `refs` 串。 */
function badges(commit: Commit): { text: string; head: boolean }[] {
  if (commit.labels.length > 0) {
    return commit.labels.slice(0, 4).map((label) => ({
      text: label.name,
      head: label.is_head,
    }));
  }
  if (!commit.refs) return [];
  return commit.refs
    .split(", ")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) =>
      item.startsWith("HEAD -> ")
        ? { text: item.slice(8), head: true }
        : { text: item, head: false },
    )
    .filter((item, index, all) => all.findIndex((other) => other.text === item.text) === index)
    .slice(0, 4);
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
          <For each={badges(props.commit)}>
            {(badge) => (
              <span class="git-badge" classList={{ "is-head": badge.head }}>
                {badge.text}
              </span>
            )}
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
    <Show when={days().length > 0} fallback={<p class="empty-state">{t("git.historyEmpty")}</p>}>
      <div class="git-scroll" onScroll={onScroll}>
        <For each={days()}>{(day) => <DayGroup day={day} onOpen={props.git.openCommit} />}</For>
        <LogFoot git={props.git} />
      </div>
    </Show>
  );
}
