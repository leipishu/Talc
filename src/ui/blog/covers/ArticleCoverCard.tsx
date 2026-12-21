import type { JSX } from "solid-js";
import { t } from "../../../i18n";
import type { ArticleCover } from "../../../ipc";
import { CoverBadge } from "./CoverBadge";
import { CoverThumb } from "./CoverThumb";
import { coverSrc } from "./coverDisplay";

const truncate: JSX.CSSProperties = {
  overflow: "hidden",
  "text-overflow": "ellipsis",
  "white-space": "nowrap",
};

function cardStyle(selected: boolean): JSX.CSSProperties {
  return {
    display: "flex",
    "flex-direction": "column",
    gap: "6px",
    padding: "8px",
    "text-align": "left",
    border: "1px solid var(--stroke)",
    "border-radius": "var(--r-lg)",
    background: "var(--bg-canvas)",
    cursor: "pointer",
    "box-shadow": selected ? "inset 0 0 0 1.5px var(--accent)" : "none",
  };
}

/** 文章封面网格里的一张卡：16:9 缩略图 + 状态角标 + 标题 + 标签。 */
export function ArticleCoverCard(props: {
  article: ArticleCover;
  selected: boolean;
  onSelect: () => void;
}) {
  const cover = () => props.article.effective;
  return (
    <button
      type="button"
      class="ui-hit"
      title={props.article.path}
      onClick={() => props.onSelect()}
      style={cardStyle(props.selected)}
    >
      <div style={{ position: "relative" }}>
        <CoverThumb
          src={coverSrc(cover())}
          alt={props.article.title}
          label={cover() ? t("covers.previewFailed") : t("covers.noCover")}
        />
        <CoverBadge
          status={props.article.status}
          style={{ position: "absolute", top: "6px", left: "6px" }}
        />
      </div>
      <span style={{ "font-size": "var(--fs-ui)", color: "var(--text-1)", ...truncate }}>
        {props.article.title || props.article.path}
      </span>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)", ...truncate }}>
        {props.article.tags.join(" · ") || props.article.path}
      </span>
    </button>
  );
}
