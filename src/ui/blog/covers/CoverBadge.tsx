import type { JSX } from "solid-js";
import { t } from "../../../i18n";
import type { CoverStatus } from "../../../ipc";
import { coverStatusColor, coverStatusKey } from "./coverDisplay";

/** 封面状态角标：本地 / 图床 / 失效 / 无封面。 */
export function CoverBadge(props: { status: CoverStatus; style?: JSX.CSSProperties }) {
  return (
    <span
      style={{
        "font-size": "var(--fs-meta)",
        color: coverStatusColor(props.status),
        background: "var(--bg-canvas)",
        border: "1px solid var(--stroke)",
        "border-radius": "var(--r-pill)",
        padding: "1px 6px",
        "white-space": "nowrap",
        ...props.style,
      }}
    >
      {t(coverStatusKey(props.status))}
    </span>
  );
}
