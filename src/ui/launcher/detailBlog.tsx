import { For, Show, createMemo, createResource } from "solid-js";
import type { WorkspaceEntry } from "../../app/workspaces";
import type { Article, Commit, RepoStatus } from "../../ipc";
import { locale, t } from "../../i18n";
import { IconChevron, IconGit, IconNote } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { Bars, type BarPoint } from "./bars";
import { ActivityPanel } from "./detailActivity";
import { loadBlogInsights } from "./insights";
import { keyOf } from "./journalModel";

function baseName(path: string): string {
  return (
    path
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.(md|markdown|mdx)$/i, "") || path
  );
}

function matches(path: string, lastDoc: string): boolean {
  const left = path.replace(/\\/g, "/");
  const right = lastDoc.replace(/\\/g, "/");
  return right.endsWith(`/${left}`) || right === left || left.endsWith(`/${right}`);
}

function recentArticles(articles: Article[], lastDoc: string): Article[] {
  return [...articles]
    .filter((article) => (article.kind ?? "post") === "post")
    .sort(
      (a, b) =>
        Number(matches(b.path, lastDoc)) - Number(matches(a.path, lastDoc)) ||
        b.date.localeCompare(a.date),
    )
    .slice(0, 8);
}

function topTags(articles: Article[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const article of articles) {
    for (const tag of article.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 8);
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

function RecentArticles(props: {
  articles: Article[];
  count: number;
  loading: boolean;
  available: boolean;
  onOpen: (path: string) => void;
}) {
  return (
    <article class="wtb-card wtb-card--recent">
      <header class="wtb-card__head">
        <div>
          <h2>{t("launcher.detail.recentArticles")}</h2>
          <p>
            {t("tool.articles")} {props.count.toLocaleString(locale())}
          </p>
        </div>
      </header>
      <Show when={!props.loading} fallback={<p class="wtb-loading">{t("embed.loading")}</p>}>
        <Show
          when={props.available}
          fallback={<p class="wtb-loading">{t("launcher.detail.desktopOnly")}</p>}
        >
          <Show
            when={props.articles.length > 0}
            fallback={<p class="wtb-loading">{t("article.empty")}</p>}
          >
            <div class="wtb-recent-list">
              <For each={props.articles}>
                {(article) => (
                  <button class="ui-hit wtb-recent-row" onClick={() => props.onOpen(article.path)}>
                    <IconNote size={16} />
                    <span data-body>
                      <span data-title>{article.title || baseName(article.path)}</span>
                      <span data-path>{article.path}</span>
                    </span>
                    <span data-tags>
                      <Show when={article.draft}>
                        <span class="wtb-chip" data-warn>
                          {t("article.drafts")}
                        </span>
                      </Show>
                      <For each={article.tags.slice(0, 2)}>
                        {(tag) => <span class="wtb-chip">#{tag}</span>}
                      </For>
                    </span>
                    <span data-meta>{article.date}</span>
                    <IconChevron size={12} />
                  </button>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </Show>
    </article>
  );
}

function LibrarySummary(props: {
  total: number;
  drafts: number;
  published: number;
  tags: Array<{ tag: string; count: number }>;
  onOpen: () => void;
}) {
  return (
    <article class="wtb-card wtb-card--side">
      <header class="wtb-card__head">
        <div>
          <h2>{t("launcher.detail.quick")}</h2>
          <p>{t("launcher.detail.library")}</p>
        </div>
      </header>
      <dl class="wtb-metrics wtb-metrics--compact">
        <div>
          <dt>{t("tool.articles")}</dt>
          <dd>{props.total.toLocaleString(locale())}</dd>
        </div>
        <div>
          <dt>{t("article.drafts")}</dt>
          <dd>{props.drafts.toLocaleString(locale())}</dd>
        </div>
        <div>
          <dt>{t("article.published")}</dt>
          <dd>{props.published.toLocaleString(locale())}</dd>
        </div>
      </dl>
      <div class="wtb-card__section">
        <h3>{t("launcher.detail.topTags")}</h3>
        <Show
          when={props.tags.length > 0}
          fallback={<p class="wtb-muted">{t("launcher.blank")}</p>}
        >
          <div class="wtb-chips">
            <For each={props.tags}>
              {(item) => (
                <span class="wtb-chip">
                  #{item.tag} <em>{item.count}</em>
                </span>
              )}
            </For>
          </div>
        </Show>
      </div>
      <footer class="single__actions">
        <Button
          tone="accent"
          appearance="solid"
          icon={<IconNote size={14} />}
          onClick={props.onOpen}
        >
          {t("launcher.detail.openArticles")}
        </Button>
      </footer>
    </article>
  );
}

function GitBody(props: { status: RepoStatus | null; commits: Commit[]; bars: BarPoint[] }) {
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
      <Bars points={props.bars} label={t("launcher.detail.gitHint")} tone="git" />
      <Show when={props.commits[0]}>
        {(commit) => (
          <p class="wtb-git__last">
            <span>{t("launcher.detail.latestCommit")}</span>
            <code>{commit().short}</code>
            <span>{commit().subject}</span>
          </p>
        )}
      </Show>
    </>
  );
}

function GitCard(props: {
  loading: boolean;
  available: boolean;
  status: RepoStatus | null;
  commits: Commit[];
  bars: BarPoint[];
  onOpen: () => void;
}) {
  const hasGit = () => props.status !== null || props.commits.length > 0;
  return (
    <article class="wtb-card wtb-git">
      <header class="wtb-card__head">
        <div>
          <h2>{t("launcher.detail.git")}</h2>
          <p>{t("launcher.detail.gitHint")}</p>
        </div>
        <Show when={props.status}>{(repo) => <span class="wtb-pill">{repo().branch}</span>}</Show>
      </header>
      <Show when={!props.loading} fallback={<p class="wtb-loading">{t("embed.loading")}</p>}>
        <Show
          when={props.available}
          fallback={<p class="wtb-loading">{t("launcher.detail.desktopOnly")}</p>}
        >
          <Show when={hasGit()} fallback={<p class="wtb-loading">{t("errors.git.missing")}</p>}>
            <GitBody status={props.status} commits={props.commits} bars={props.bars} />
          </Show>
        </Show>
      </Show>
      <footer class="single__actions">
        <Button appearance="soft" icon={<IconGit size={14} />} onClick={props.onOpen}>
          {t("launcher.detail.openGit")}
        </Button>
      </footer>
    </article>
  );
}

/** 博客详情：最近文章、文章库概览、Git 提交图表与写作活动。 */
export function BlogPanel(props: { entry: WorkspaceEntry; actions: LauncherActions }) {
  const [data] = createResource(
    () => props.entry.root,
    (root) => loadBlogInsights(root),
  );
  const articles = () => data()?.articles ?? [];
  const posts = createMemo(() =>
    articles().filter((article) => (article.kind ?? "post") === "post"),
  );
  const drafts = createMemo(() => posts().filter((article) => article.draft).length);
  const recent = createMemo(() => recentArticles(articles(), props.entry.lastDoc));
  const tags = createMemo(() => topTags(posts()));
  const status = () => data()?.status ?? null;
  const commits = () => data()?.commits ?? [];
  const bars = createMemo(() => commitBars(commits(), new Date()));
  const open = (path: string) => props.actions.openDocument(props.entry, path);
  return (
    <div class="wtb-cards">
      <RecentArticles
        articles={recent()}
        count={posts().length}
        loading={data.loading}
        available={data()?.available ?? false}
        onOpen={open}
      />
      <LibrarySummary
        total={posts().length}
        drafts={drafts()}
        published={posts().length - drafts()}
        tags={tags()}
        onOpen={() => props.actions.open(props.entry)}
      />
      <GitCard
        loading={data.loading}
        available={data()?.available ?? false}
        status={status()}
        commits={commits()}
        bars={bars()}
        onOpen={() => props.actions.openGit(props.entry)}
      />
      <ActivityPanel />
    </div>
  );
}
