import { For, Show, createMemo, createResource } from "solid-js";
import { absoluteOf, relativeTo } from "../../app/paths";
import { focusPane, openDoc, paneTab, sessions, tabById } from "../../app/modes/store";
import { revealLine } from "../../app/modes/scroll";
import { fsRev, showToast } from "../../app/store";
import { loadDocument } from "../../app/document";
import { t } from "../../i18n";
import { notesLinks, type BacklinkRef, type LinkInfo } from "../../ipc/notes";
import { errorText } from "../../notes/errors";

const EMPTY: LinkInfo = { backlinks: [], outgoing: [] };

const NOTE_STYLE = {
  margin: "0",
  padding: "0 4px",
  color: "var(--text-3)",
  "font-size": "var(--fs-meta)",
} as const;

/** 当前博客文档在索引里的反链，按来源文章分组。 */
function useBacklinks() {
  const root = () => sessions.blog.root;
  const path = () => tabById("blog", paneTab("blog", focusPane("blog")))?.path ?? null;

  const [info] = createResource(
    () => ({ root: root(), path: path(), rev: fsRev() }),
    async (input): Promise<LinkInfo> => {
      if (!input.root || !input.path) return EMPTY;
      try {
        return await notesLinks(input.root, relativeTo(input.root, input.path));
      } catch {
        return EMPTY;
      }
    },
  );

  const groups = createMemo(() => {
    const map = new Map<string, BacklinkRef[]>();
    for (const item of info()?.backlinks ?? []) {
      const bucket = map.get(item.path);
      if (bucket) bucket.push(item);
      else map.set(item.path, [item]);
    }
    return [...map.entries()];
  });

  const openAt = async (rel: string, line: number): Promise<void> => {
    const base = root();
    if (!base) return;
    const abs = absoluteOf(base, rel);
    try {
      openDoc(abs, await loadDocument(abs));
      requestAnimationFrame(() => revealLine(line));
    } catch (error) {
      showToast(t("toast.openFailed", { reason: errorText(error) }));
    }
  };

  return {
    path,
    groups,
    count: () => info()?.backlinks.length ?? 0,
    openAt,
  };
}

function BacklinkHit(props: { item: BacklinkRef; onOpen: (rel: string, line: number) => void }) {
  return (
    <button
      type="button"
      class="ui-row"
      onClick={() => props.onOpen(props.item.path, props.item.line)}
      style={{
        display: "flex",
        gap: "8px",
        padding: "4px 6px",
        border: "none",
        "border-radius": "var(--r-sm)",
        background: "transparent",
        color: "var(--text-2)",
        "font-size": "var(--fs-meta)",
        "text-align": "left",
        cursor: "pointer",
      }}
    >
      <span style={{ color: "var(--text-3)", "flex-shrink": "0" }}>{props.item.line}</span>
      <span style={{ overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" }}>
        {props.item.text}
      </span>
    </button>
  );
}

function BacklinkGroup(props: {
  source: string;
  items: BacklinkRef[];
  onOpen: (rel: string, line: number) => void;
}) {
  return (
    <section style={{ display: "flex", "flex-direction": "column" }}>
      <header
        title={props.source}
        style={{
          display: "flex",
          "justify-content": "space-between",
          gap: "8px",
          padding: "4px",
          color: "var(--text-2)",
          "font-size": "var(--fs-meta)",
          "font-weight": "600",
        }}
      >
        <span>{props.source.split("/").pop() ?? props.source}</span>
        <span style={{ color: "var(--text-3)" }}>{props.items.length}</span>
      </header>
      <For each={props.items}>{(item) => <BacklinkHit item={item} onOpen={props.onOpen} />}</For>
    </section>
  );
}

/** 博客侧栏的反链面板：复用笔记索引的 `notes_links`，根目录切到当前博客仓库。
 *  改名联动改写引用后 fsRev 递增，这里跟着重新查询。 */
export function BacklinksPanel() {
  const data = useBacklinks();
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "6px", padding: "8px" }}>
      <Show when={data.path()} fallback={<p style={NOTE_STYLE}>{t("blog.backlinks.noDoc")}</p>}>
        <p style={NOTE_STYLE}>{t("blog.backlinks.lead", { count: data.count() })}</p>
        <Show
          when={data.groups().length > 0}
          fallback={<p style={NOTE_STYLE}>{t("blog.backlinks.empty")}</p>}
        >
          <For each={data.groups()}>
            {([source, items]) => (
              <BacklinkGroup
                source={source}
                items={items}
                onOpen={(rel, line) => void data.openAt(rel, line)}
              />
            )}
          </For>
        </Show>
      </Show>
    </div>
  );
}
