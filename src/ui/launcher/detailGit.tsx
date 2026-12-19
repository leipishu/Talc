import { For, Show, createEffect, createMemo, createSignal, on } from "solid-js";
import { showToast } from "../../app/store";
import type { Commit, RepoStatus } from "../../ipc";
import { gitCommitDetail, gitDiffStructured } from "../../ipc";
import { locale, t } from "../../i18n";
import { DiffSheet } from "../git/DiffView";
import type { SheetState } from "../git/sheet";
import { IconGit } from "../icons";
import { Button } from "../kit/core/Button";
import { Bars, type BarPoint } from "./bars";
import { COMMIT_PAGE, loadMoreCommits } from "./insights";
import { keyOf } from "./journalModel";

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

function commitBars(commits: Commit[], today: Date): BarPoint[] {
  const counts: Record<string, number> = {};
  for (const commit of commits) {
    const key = keyOf(new Date(commit.time * 1000));
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (13 - index));
    const key = keyOf(date);
    return { key, label: String(date.getDate()), value: counts[key] ?? 0 };
  });
}

function GitSummary(props: { status: RepoStatus | null; commits: Commit[]; bars: BarPoint[] }) {
  return (
    <>
      <dl class="wtb-metrics wtb-metrics--compact">
        <div>
          <dt>{t("git.currentBranch")}</dt>
          <dd>{props.status?.branch || "—"}</dd>
        </div>
        <div>
          <dt>{t("git.tabChanges")}</dt>
          <dd>{(props.status?.changes.length ?? 0).toLocaleString(locale())}</dd>
        </div>
        <div>
          <dt>{t("git.commit")}</dt>
          <dd>{props.commits.length.toLocaleString(locale())}</dd>
        </div>
      </dl>
      <Bars points={props.bars} label={t("launcher.detail.gitHint")} />
    </>
  );
}

function useCommitFeed(root: () => string, initial: () => Commit[]) {
  const [extra, setExtra] = createSignal<Commit[]>([]);
  const [moreBusy, setMoreBusy] = createSignal(false);
  const [exhausted, setExhausted] = createSignal(false);
  createEffect(
    on(initial, (list) => {
      setExtra([]);
      setExhausted(list.length < COMMIT_PAGE);
    }),
  );
  const commits = () => [...initial(), ...extra()];
  const loadMore = async (): Promise<void> => {
    if (moreBusy() || exhausted()) return;
    setMoreBusy(true);
    try {
      const next = await loadMoreCommits(root(), commits().length);
      if (next.length < COMMIT_PAGE) setExhausted(true);
      setExtra((previous) => [...previous, ...next]);
    } finally {
      setMoreBusy(false);
    }
  };
  return { commits, moreBusy, exhausted, loadMore };
}

function useCommitSheet(root: () => string) {
  const [sheet, setSheet] = createSignal<SheetState | null>(null);
  const [opening, setOpening] = createSignal<string | null>(null);
  const openCommit = async (commit: Commit): Promise<void> => {
    setOpening(commit.hash);
    try {
      setSheet({ kind: "commit", detail: await gitCommitDetail(root(), commit.hash) });
    } catch {
      showToast(t("launcher.detail.commitFailed"));
    } finally {
      setOpening(null);
    }
  };
  const openCommitFile = async (path: string): Promise<void> => {
    const state = sheet();
    if (state?.kind !== "commit") return;
    try {
      const diff = await gitDiffStructured(root(), path, false, state.detail.hash);
      setSheet({
        kind: "diff",
        diff,
        title: path,
        subtitle: state.detail.short,
        back: state.detail,
      });
    } catch {
      showToast(t("launcher.detail.commitFailed"));
    }
  };
  const backToCommit = (): void => {
    const state = sheet();
    if (state?.kind === "diff" && state.back) {
      setSheet({ kind: "commit", detail: state.back });
    }
  };
  return { sheet, setSheet, opening, openCommit, openCommitFile, backToCommit };
}

function CommitList(props: {
  commits: Commit[];
  opening: string | null;
  exhausted: boolean;
  busy: boolean;
  onOpen: (commit: Commit) => void;
  onMore: () => void;
}) {
  return (
    <Show
      when={props.commits.length > 0}
      fallback={<p class="wtb-loading">{t("git.historyEmpty")}</p>}
    >
      <div class="wtb-git__scroll">
        <ul class="git-history">
          <For each={props.commits}>
            {(commit) => (
              <li>
                <button
                  class="ui-hit git-commit"
                  title={commit.hash}
                  disabled={props.opening === commit.hash}
                  onClick={() => props.onOpen(commit)}
                >
                  <span class="git-history__subject">{commit.subject}</span>
                  <span class="git-history__meta">
                    <span class="git-history__hash">{commit.short}</span>
                    <span class="git-history__author">{commit.author}</span>
                    <span>{commit.date}</span>
                    <For each={badges(commit.refs)}>
                      {(badge) => <span class="git-badge">{badge}</span>}
                    </For>
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>
        <div class="git-more">
          <Show
            when={!props.exhausted}
            fallback={<span class="git-more__done">{t("git.endOfLog")}</span>}
          >
            <Show
              when={!props.busy}
              fallback={<span class="git-more__busy">{t("git.loading")}</span>}
            >
              <Button size="sm" appearance="ghost" onClick={props.onMore}>
                {t("git.loadMore")}
              </Button>
            </Show>
          </Show>
        </div>
      </div>
    </Show>
  );
}

function GitHistory(props: {
  commits: Commit[];
  opening: string | null;
  exhausted: boolean;
  busy: boolean;
  onOpen: (commit: Commit) => void;
  onMore: () => void;
}) {
  return (
    <section class="wtb-git__history" aria-label={t("launcher.detail.commitHistory")}>
      <header class="wtb-git__history-head">
        <h3>{t("launcher.detail.commitHistory")}</h3>
        <span>{props.commits.length.toLocaleString(locale())}</span>
      </header>
      <CommitList
        commits={props.commits}
        opening={props.opening}
        exhausted={props.exhausted}
        busy={props.busy}
        onOpen={props.onOpen}
        onMore={props.onMore}
      />
    </section>
  );
}

function GitContent(props: {
  loading: boolean;
  available: boolean;
  status: RepoStatus | null;
  commits: Commit[];
  bars: BarPoint[];
  history: Parameters<typeof GitHistory>[0];
}) {
  const hasGit = () => props.status !== null || props.commits.length > 0;
  return (
    <Show when={!props.loading} fallback={<p class="wtb-loading">{t("embed.loading")}</p>}>
      <Show
        when={props.available}
        fallback={<p class="wtb-loading">{t("launcher.detail.desktopOnly")}</p>}
      >
        <Show when={hasGit()} fallback={<p class="wtb-loading">{t("errors.git.missing")}</p>}>
          <GitSummary status={props.status} commits={props.commits} bars={props.bars} />
          <GitHistory {...props.history} />
        </Show>
      </Show>
    </Show>
  );
}

/** 博客详情里的 Git 卡：指标、14 天动态与可翻阅的提交历史；点提交看详情与 diff。 */
export function GitCard(props: {
  root: string;
  loading: boolean;
  available: boolean;
  status: RepoStatus | null;
  commits: Commit[];
  onOpen: () => void;
}) {
  const root = () => props.root;
  const feed = useCommitFeed(root, () => props.commits);
  const sheet = useCommitSheet(root);
  const bars = createMemo(() => commitBars(feed.commits(), new Date()));
  return (
    <article class="wtb-card wtb-git">
      <header class="wtb-card__head">
        <div>
          <h2>{t("launcher.detail.git")}</h2>
          <p>{t("launcher.detail.gitHint")}</p>
        </div>
        <Show when={props.status}>{(repo) => <span class="wtb-pill">{repo().branch}</span>}</Show>
      </header>
      <GitContent
        loading={props.loading}
        available={props.available}
        status={props.status}
        commits={feed.commits()}
        bars={bars()}
        history={{
          commits: feed.commits(),
          opening: sheet.opening(),
          exhausted: feed.exhausted(),
          busy: feed.moreBusy(),
          onOpen: (commit) => void sheet.openCommit(commit),
          onMore: () => void feed.loadMore(),
        }}
      />
      <footer class="single__actions">
        <Button appearance="soft" icon={<IconGit size={14} />} onClick={props.onOpen}>
          {t("launcher.detail.openGit")}
        </Button>
      </footer>
      <Show when={sheet.sheet()}>
        {(state) => (
          <DiffSheet
            state={state()}
            onClose={() => sheet.setSheet(null)}
            onFile={(path) => void sheet.openCommitFile(path)}
            onBack={sheet.backToCommit}
          />
        )}
      </Show>
    </article>
  );
}
