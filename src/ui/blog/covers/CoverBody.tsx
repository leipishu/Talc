import { Match, Show, Switch } from "solid-js";
import type { CoverView } from "../../../app/covers";
import { t } from "../../../i18n";
import { isDesktop, type ArticleCover, type CoverIndex } from "../../../ipc";
import { ArticleCovers } from "./ArticleCovers";
import { CoverDetail } from "./CoverDetail";
import { CoverLibrary } from "./CoverLibrary";

interface BodyProps {
  data: CoverIndex | null;
  view: CoverView;
  articles: ArticleCover[];
  article: string | null;
  cover: string | null;
  folder: string;
  root: string;
  error: string | null;
  onArticle: (path: string) => void;
  onCover: (key: string) => void;
  onFolder: (folder: string) => void;
  onPick: (path: string) => void;
  onRemove: (path: string) => void;
  onPin: (path: string, folder: string | null) => void;
  onAssign: (value: string, label: string) => void;
  onRename: (path: string) => void;
  onResize: (path: string) => void;
  onDelete: (path: string) => void;
  onOpen: (path: string) => void;
}

function CoverSplit(props: {
  data: CoverIndex;
  cover: string | null;
  folder: string;
  onCover: (key: string) => void;
  onFolder: (folder: string) => void;
  onAssign: (value: string, label: string) => void;
  onRename: (path: string) => void;
  onResize: (path: string) => void;
  onDelete: (path: string) => void;
  onOpen: (path: string) => void;
}) {
  return (
    <div
      style={{
        display: "grid",
        "grid-template-columns": "minmax(0, 1.35fr) minmax(0, 1fr)",
        gap: "16px",
        "align-items": "start",
      }}
    >
      <CoverLibrary
        folders={props.data.folders}
        remotes={props.data.remotes}
        selected={props.cover}
        folder={props.folder}
        onFolder={props.onFolder}
        onSelect={props.onCover}
      />
      <div
        style={{
          position: "sticky",
          top: "0",
          border: "1px solid var(--stroke)",
          "border-radius": "var(--r-lg)",
          padding: "12px",
          background: "var(--bg-canvas)",
        }}
      >
        <CoverDetail
          index={props.data}
          selected={props.cover}
          onAssign={props.onAssign}
          onRename={props.onRename}
          onResize={props.onResize}
          onDelete={props.onDelete}
          onOpen={props.onOpen}
        />
      </div>
    </div>
  );
}

/** 工作台正文：桌面端判断、加载/错误/空态与两个视图的分派。 */
export function CoverBody(props: BodyProps) {
  return (
    <Show when={isDesktop} fallback={<p class="art-hint">{t("covers.desktopOnly")}</p>}>
      <Show
        when={!props.error}
        fallback={<p class="art-hint">{t("covers.error", { code: props.error ?? "unknown" })}</p>}
      >
        <Show when={props.data} fallback={<p class="art-hint">{t("covers.loading")}</p>}>
          {(data) => (
            <Switch>
              <Match when={props.view === "articles"}>
                <ArticleCovers
                  articles={props.articles}
                  selected={props.article}
                  root={props.root}
                  onSelect={props.onArticle}
                  onPick={props.onPick}
                  onRemove={props.onRemove}
                  onPin={props.onPin}
                  onOpen={props.onOpen}
                />
              </Match>
              <Match when={props.view === "covers"}>
                <CoverSplit
                  data={data()}
                  cover={props.cover}
                  folder={props.folder}
                  onCover={props.onCover}
                  onFolder={props.onFolder}
                  onAssign={props.onAssign}
                  onRename={props.onRename}
                  onResize={props.onResize}
                  onDelete={props.onDelete}
                  onOpen={props.onOpen}
                />
              </Match>
            </Switch>
          )}
        </Show>
      </Show>
    </Show>
  );
}
