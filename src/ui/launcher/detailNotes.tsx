import { For, Show, createMemo, createResource } from "solid-js";
import type { WorkspaceEntry } from "../../app/workspaces";
import type { GraphData, NoteBrief } from "../../ipc/notes";
import { locale, t } from "../../i18n";
import { IconChevron, IconGraph, IconNote } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ActivityPanel } from "./detailActivity";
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

function GraphMap(props: { data: GraphData | null }) {
  const layout = createMemo(() => {
    const data = props.data;
    if (!data) return { nodes: [], edges: [] };
    const picked = [...data.nodes].sort((a, b) => b.degree - a.degree).slice(0, 22);
    const count = picked.length;
    const inner = Math.min(8, Math.max(0, count - 1));
    const outer = Math.max(1, count - 1 - inner);
    const placed = picked.map((node, index) => {
      if (index === 0) return { node, x: 180, y: 95 };
      const isInner = index <= inner;
      const slot = isInner ? index - 1 : index - 1 - inner;
      const ring = isInner ? inner : outer;
      const angle = (slot / Math.max(1, ring)) * Math.PI * 2 - Math.PI / 2;
      const radius = isInner ? 45 : 76;
      return {
        node,
        x: 180 + Math.cos(angle) * radius,
        y: 95 + Math.sin(angle) * radius * 0.82,
      };
    });
    const ids = new Set(placed.map((item) => item.node.id));
    return {
      nodes: placed,
      edges: data.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
    };
  });
  return (
    <svg class="wtb-graphmap" viewBox="0 0 360 190" role="img" aria-label={t("notes.graph.title")}>
      <For each={layout().edges}>
        {(edge) => {
          const from = () => layout().nodes.find((item) => item.node.id === edge.source);
          const to = () => layout().nodes.find((item) => item.node.id === edge.target);
          return (
            <Show when={from() && to()}>
              <line
                class="wtb-graphmap__edge"
                x1={from()?.x}
                y1={from()?.y}
                x2={to()?.x}
                y2={to()?.y}
              />
            </Show>
          );
        }}
      </For>
      <For each={layout().nodes}>
        {(item, index) => (
          <circle
            class="wtb-graphmap__node"
            cx={item.x}
            cy={item.y}
            r={3.5 + Math.min(item.node.degree, 8) * 0.55}
            data-root={index() === 0 ? "true" : undefined}
          />
        )}
      </For>
    </svg>
  );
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
  links: number;
  tags: number;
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
          <dt>{t("launcher.detail.linksCount")}</dt>
          <dd>{props.links}</dd>
        </div>
        <div>
          <dt>{t("notes.side.tags")}</dt>
          <dd>{props.tags}</dd>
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

function GraphCard(props: { graph: GraphData | null; onOpen: () => void }) {
  return (
    <article class="wtb-card wtb-graph">
      <header class="wtb-card__head">
        <div>
          <h2>{t("notes.graph.title")}</h2>
          <p>
            {t("launcher.detail.graphSummary", {
              notes: props.graph?.nodes.length ?? 0,
              links: props.graph?.edges.length ?? 0,
            })}
          </p>
        </div>
      </header>
      <Show
        when={(props.graph?.nodes.length ?? 0) > 0}
        fallback={<p class="wtb-loading">{t("launcher.detail.emptyNotes")}</p>}
      >
        <button
          class="ui-hit wtb-graph__canvas"
          aria-label={t("launcher.detail.openGraph")}
          onClick={props.onOpen}
        >
          <GraphMap data={props.graph} />
        </button>
      </Show>
      <footer class="single__actions">
        <Button appearance="soft" icon={<IconGraph size={14} />} onClick={props.onOpen}>
          {t("launcher.detail.openGraph")}
        </Button>
      </footer>
    </article>
  );
}

/** 笔记详情：最近笔记、知识库概览、知识图谱与写作活动。 */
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
  const graph = () => data()?.graph ?? null;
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
        links={graph()?.edges.length ?? 0}
        tags={tagCount()}
        top={tags()}
        onOpen={() => props.actions.open(props.entry)}
      />
      <GraphCard graph={graph()} onOpen={() => props.actions.openGraph(props.entry)} />
      <ActivityPanel />
    </div>
  );
}
