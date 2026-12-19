import { For, Show, createMemo, createResource } from "solid-js";
import { dayKey, wordsOn } from "../../app/activity";
import { workspaceId, type WorkspaceEntry } from "../../app/workspaces";
import type { NoteBrief } from "../../ipc/notes";
import { locale, t } from "../../i18n";
import { IconChevron, IconNote } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ActivityPanel } from "./detailActivity";
import { GraphCard } from "./detailGraph";
import { loadNotesInsights } from "./insights";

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

function recentNotes(notes: NoteBrief[], lastDoc: string): NoteBrief[] {
  return [...notes]
    .sort(
      (a, b) =>
        Number(matches(b.path, lastDoc)) - Number(matches(a.path, lastDoc)) || b.mtime - a.mtime,
    )
    .slice(0, 8);
}

function topTags(notes: NoteBrief[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const note of notes) {
    for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 8);
}

function RecentNotes(props: {
  notes: NoteBrief[];
  count: number;
  loading: boolean;
  onOpen: (path: string) => void;
}) {
  return (
    <article class="wtb-card wtb-card--recent">
      <header class="wtb-card__head">
        <div>
          <h2>{t("launcher.detail.recentNotes")}</h2>
          <p>
            {t("launcher.detail.notesCount")} {props.count}
          </p>
        </div>
      </header>
      <Show when={!props.loading} fallback={<p class="wtb-loading">{t("embed.loading")}</p>}>
        <Show
          when={props.notes.length > 0}
          fallback={<p class="wtb-loading">{t("launcher.detail.emptyNotes")}</p>}
        >
          <div class="wtb-recent-list">
            <For each={props.notes}>
              {(note) => (
                <button class="ui-hit wtb-recent-row" onClick={() => props.onOpen(note.path)}>
                  <IconNote size={16} />
                  <span data-body>
                    <span data-title>{note.title || baseName(note.path)}</span>
                    <span data-path>{note.path}</span>
                  </span>
                  <span data-tags>
                    <For each={note.tags.slice(0, 2)}>
                      {(tag) => <span class="wtb-chip">#{tag}</span>}
                    </For>
                  </span>
                  <span data-meta>
                    {note.mtime > 0
                      ? new Date(note.mtime).toLocaleDateString(locale(), {
                          month: "numeric",
                          day: "numeric",
                        })
                      : ""}
                  </span>
                  <IconChevron size={12} />
                </button>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </article>
  );
}

function NotesSummary(props: {
  count: number;
  tags: number;
  wordsToday: number;
  top: Array<{ tag: string; count: number }>;
  onOpen: () => void;
}) {
  return (
    <article class="wtb-card wtb-card--side">
      <header class="wtb-card__head">
        <div>
          <h2>{t("launcher.detail.quick")}</h2>
          <p>{t("launcher.detail.notesCount")}</p>
        </div>
      </header>
      <dl class="wtb-metrics wtb-metrics--compact">
        <div>
          <dt>{t("launcher.detail.notesCount")}</dt>
          <dd>{props.count}</dd>
        </div>
        <div>
          <dt>{t("notes.side.tags")}</dt>
          <dd>{props.tags}</dd>
        </div>
        <div>
          <dt>{t("launcher.workbench.wordsToday")}</dt>
          <dd>{props.wordsToday.toLocaleString(locale())}</dd>
        </div>
      </dl>
      <div class="wtb-card__section">
        <h3>{t("launcher.detail.topTags")}</h3>
        <Show when={props.top.length > 0} fallback={<p class="wtb-muted">{t("launcher.blank")}</p>}>
          <div class="wtb-chips">
            <For each={props.top}>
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
          {t("launcher.openVault")}
        </Button>
      </footer>
    </article>
  );
}

/** 笔记详情：最近笔记、知识库概览、真实知识图谱与按工作区统计的写作活动。 */
export function NotesPanel(props: { entry: WorkspaceEntry; actions: LauncherActions }) {
  const [data] = createResource(
    () => props.entry.root,
    (root) => loadNotesInsights(root),
  );
  const recent = createMemo(() => recentNotes(data()?.notes ?? [], props.entry.lastDoc));
  const tags = createMemo(() => topTags(data()?.notes ?? []));
  const tagCount = createMemo(
    () => new Set((data()?.notes ?? []).flatMap((note) => note.tags)).size,
  );
  const workspace = () => workspaceId(props.entry.mode, props.entry.root);
  const open = (path: string) => props.actions.openDocument(props.entry, path);
  return (
    <div class="wtb-cards">
      <RecentNotes
        notes={recent()}
        count={data()?.notes.length ?? 0}
        loading={data.loading}
        onOpen={open}
      />
      <NotesSummary
        count={data()?.notes.length ?? 0}
        tags={tagCount()}
        wordsToday={wordsOn(dayKey(Date.now()), workspace())}
        top={tags()}
        onOpen={() => props.actions.open(props.entry)}
      />
      <GraphCard entry={props.entry} actions={props.actions} />
      <ActivityPanel workspace={workspace()} />
    </div>
  );
}
