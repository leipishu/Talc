import { For, Show } from "solid-js";
import { t } from "../../../i18n";
import type { ArticleCover } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { CoverBadge } from "./CoverBadge";
import { MetaRow } from "./CoverMeta";
import { CoverThumb } from "./CoverThumb";
import { coverSrc, formatBytes, reasonText, repoSrc } from "./coverDisplay";

function FolderScores(props: { article: ArticleCover }) {
  return (
    <Show when={props.article.folder_scores.length > 0}>
      <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
        <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
          {t("covers.folderScores")}
        </span>
        <For each={props.article.folder_scores.slice(0, 5)}>
          {(item) => (
            <div
              style={{
                display: "flex",
                "flex-direction": "column",
                gap: "2px",
                padding: "6px 8px",
                background: "var(--bg-inset)",
                "border-radius": "var(--r-sm)",
              }}
            >
              <div style={{ display: "flex", gap: "8px", "align-items": "center" }}>
                <span
                  title={item.folder}
                  style={{
                    flex: "1",
                    "min-width": "0",
                    overflow: "hidden",
                    "text-overflow": "ellipsis",
                    "white-space": "nowrap",
                    "font-size": "var(--fs-meta)",
                    color: "var(--text-1)",
                  }}
                >
                  {item.folder}
                </span>
                <span
                  style={{ flex: "none", "font-size": "var(--fs-meta)", color: "var(--text-2)" }}
                >
                  {t("covers.score", { score: item.score })}
                </span>
              </div>
              <For each={item.reasons}>
                {(reason) => (
                  <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
                    {reasonText(reason)}
                  </span>
                )}
              </For>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}

function Candidates(props: { article: ArticleCover }) {
  return (
    <Show when={props.article.candidates.length > 0}>
      <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
        <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
          {t("covers.candidates")}
        </span>
        <div
          style={{
            display: "grid",
            "grid-template-columns": "repeat(3, minmax(0, 1fr))",
            gap: "6px",
          }}
        >
          <For each={props.article.candidates}>
            {(item) => (
              <div
                title={item.path}
                style={{ display: "flex", "flex-direction": "column", gap: "2px" }}
              >
                <CoverThumb
                  src={repoSrc(item.path)}
                  alt={item.path}
                  label={t("covers.previewFailed")}
                  radius="var(--r-sm)"
                />
                <span
                  style={{
                    "font-size": "var(--fs-meta)",
                    color: "var(--text-2)",
                    overflow: "hidden",
                    "text-overflow": "ellipsis",
                    "white-space": "nowrap",
                  }}
                >
                  {item.path.split("/").pop()}
                </span>
                <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
                  {item.used_by > 0
                    ? t("covers.usedBy", { count: item.used_by })
                    : t("covers.unused")}
                </span>
              </div>
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}

function CoverFacts(props: { article: ArticleCover }) {
  const cover = () => props.article.effective;
  const dims = () => {
    const item = cover();
    return item?.width && item.height ? `${item.width} × ${item.height}` : "—";
  };
  return (
    <Show when={cover()}>
      {(item) => (
        <div style={{ display: "flex", "flex-direction": "column", gap: "4px" }}>
          <MetaRow
            label={t("covers.sourceKind")}
            value={t(item().kind === "remote" ? "covers.source.remote" : "covers.source.local")}
          />
          <Show when={item().field}>
            {(field) => <MetaRow label={t("covers.field")} value={field()} mono />}
          </Show>
          <MetaRow label={t("covers.path")} value={item().resolved} mono />
          <Show when={item().url}>
            <MetaRow label={t("covers.url")} value={item().url ?? ""} mono />
          </Show>
          <MetaRow label={t("covers.size")} value={dims()} />
          <Show when={item().bytes}>
            <MetaRow label={t("covers.bytes")} value={formatBytes(item().bytes)} />
          </Show>
        </div>
      )}
    </Show>
  );
}

function removable(article: ArticleCover): boolean {
  const field = article.explicit?.field;
  return Boolean(field) && !field?.includes(".");
}

function InspectorHead(props: { article: ArticleCover }) {
  return (
    <div
      style={{
        display: "flex",
        gap: "8px",
        "align-items": "flex-start",
        "justify-content": "space-between",
      }}
    >
      <div style={{ "min-width": "0" }}>
        <div
          title={props.article.path}
          style={{
            "font-size": "var(--fs-ui-lg)",
            "font-weight": 500,
            color: "var(--text-1)",
            overflow: "hidden",
            "text-overflow": "ellipsis",
            "white-space": "nowrap",
          }}
        >
          {props.article.title || props.article.path}
        </div>
        <div
          style={{
            "font-size": "var(--fs-meta)",
            color: "var(--text-3)",
            "word-break": "break-all",
          }}
        >
          {props.article.path}
        </div>
      </div>
      <CoverBadge status={props.article.status} />
    </div>
  );
}

/** 选中文章的封面检查器：当前封面、来源、打分理由与候选封面（只读）。 */
export function CoverInspector(props: {
  article: ArticleCover;
  root: string;
  onPick: (path: string) => void;
  onRemove: (path: string) => void;
  onPin: (path: string, folder: string | null) => void;
  onOpen: (path: string) => void;
}) {
  const cover = () => props.article.effective;
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "10px" }}>
      <InspectorHead article={props.article} />
      <CoverThumb
        src={coverSrc(cover())}
        alt={props.article.title}
        label={cover() ? t("covers.previewFailed") : t("covers.noCover")}
      />
      <CoverFacts article={props.article} />
      <Show when={!cover() && props.article.recommended_folder}>
        <MetaRow
          label={t("covers.recommendFolder")}
          value={props.article.recommended_folder ?? ""}
          mono
        />
      </Show>
      <FolderScores article={props.article} />
      <Candidates article={props.article} />
      <div style={{ display: "flex", gap: "8px", "flex-wrap": "wrap" }}>
        <Button size="sm" tone="accent" onClick={() => props.onPick(props.article.path)}>
          {t("covers.pick")}
        </Button>
        <Show when={removable(props.article)}>
          <Button size="sm" appearance="ghost" onClick={() => props.onRemove(props.article.path)}>
            {t("covers.remove")}
          </Button>
        </Show>
        <Show when={props.article.recommended_folder}>
          {(folder) => (
            <Button
              size="sm"
              appearance="ghost"
              onClick={() =>
                props.onPin(props.article.path, props.article.pinned_folder ? null : folder())
              }
            >
              {props.article.pinned_folder ? t("covers.unpin") : t("covers.pin")}
            </Button>
          )}
        </Show>
        <Button size="sm" onClick={() => props.onOpen(props.article.path)}>
          {t("covers.openInEditor")}
        </Button>
      </div>
    </div>
  );
}
