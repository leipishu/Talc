import { For, Show } from "solid-js";
import { t } from "../../../i18n";
import type { ArticleCover } from "../../../ipc";
import { ArticleCoverCard } from "./ArticleCoverCard";
import { CoverInspector } from "./CoverInspector";

function InspectorPane(props: {
  article: ArticleCover | null;
  root: string;
  onPick: (path: string) => void;
  onRemove: (path: string) => void;
  onPin: (path: string, folder: string | null) => void;
  onOpen: (path: string) => void;
}) {
  return (
    <div
      style={{
        position: "sticky",
        top: "0",
        background: "var(--bg-canvas)",
        border: "1px solid var(--stroke)",
        "border-radius": "var(--r-lg)",
        padding: "12px",
      }}
    >
      <Show
        when={props.article}
        fallback={
          <p class="art-hint" style={{ margin: "8px 4px" }}>
            {t("covers.selectArticle")}
          </p>
        }
      >
        {(article) => (
          <CoverInspector
            article={article()}
            root={props.root}
            onPick={props.onPick}
            onRemove={props.onRemove}
            onPin={props.onPin}
            onOpen={props.onOpen}
          />
        )}
      </Show>
    </div>
  );
}

/** 按文章视图：左边文章封面网格，右边选中文章的封面检查器。 */
export function ArticleCovers(props: {
  articles: ArticleCover[];
  selected: string | null;
  root: string;
  onSelect: (path: string) => void;
  onPick: (path: string) => void;
  onRemove: (path: string) => void;
  onPin: (path: string, folder: string | null) => void;
  onOpen: (path: string) => void;
}) {
  const current = () => props.articles.find((item) => item.path === props.selected) ?? null;

  return (
    <div
      style={{
        display: "grid",
        "grid-template-columns": "minmax(0, 1fr) 320px",
        gap: "16px",
        "align-items": "start",
      }}
    >
      <Show when={props.articles.length > 0} fallback={<p class="art-hint">{t("covers.empty")}</p>}>
        <div
          style={{
            display: "grid",
            "grid-template-columns": "repeat(auto-fill, minmax(190px, 1fr))",
            gap: "12px",
          }}
        >
          <For each={props.articles}>
            {(article) => (
              <ArticleCoverCard
                article={article}
                selected={article.path === props.selected}
                onSelect={() => props.onSelect(article.path)}
              />
            )}
          </For>
        </div>
      </Show>
      <InspectorPane
        article={current()}
        root={props.root}
        onPick={props.onPick}
        onRemove={props.onRemove}
        onPin={props.onPin}
        onOpen={props.onOpen}
      />
    </div>
  );
}
