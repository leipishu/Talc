import type { ThreadDetails } from "../ext/github";
import { t } from "../i18n";

/** 悬停卡顶部的信息区：状态色、仓库 / 作者、分支行内代码与 diff 红绿统计。 */

export function stateLabel(details: ThreadDetails): string {
  if (details.merged) return t("editor.github.merged");
  if (details.draft) return t("editor.github.draft");
  return details.state === "closed" ? t("editor.github.closed") : t("editor.github.open");
}

export function stateColor(details: ThreadDetails): string {
  if (details.merged) return "var(--accent-violet)";
  if (details.draft) return "var(--accent-amber)";
  if (details.state === "closed") return "var(--danger)";
  return "var(--accent-green)";
}

function span(text: string, style: string): HTMLElement {
  const node = document.createElement("span");
  node.textContent = text;
  node.style.cssText = style;
  return node;
}

function separator(): HTMLElement {
  return span("·", "color:var(--text-3)");
}

function codeChip(text: string): HTMLElement {
  const code = document.createElement("code");
  code.textContent = text;
  code.style.cssText = [
    "display:inline-block",
    "max-width:100%",
    "overflow:hidden",
    "text-overflow:ellipsis",
    "vertical-align:bottom",
    "padding:1px 5px",
    "border-radius:var(--r-sm)",
    "font-family:var(--font-source)",
    "font-size:11px",
    "line-height:1.5",
    "color:var(--accent)",
    "background:var(--accent-soft)",
    "white-space:nowrap",
  ].join(";");
  return code;
}

export function renderMeta(container: HTMLElement, details: ThreadDetails): void {
  const parts: HTMLElement[] = [
    span(details.repo, "font-family:var(--font-source);font-size:11px;color:var(--text-2)"),
  ];
  if (details.author) {
    parts.push(span(t("editor.github.author", { login: details.author }), "color:var(--accent)"));
  }
  parts.push(span(t("editor.github.comments", { count: details.comments }), "color:var(--text-3)"));
  container.replaceChildren();
  parts.forEach((part, index) => {
    if (index > 0) container.append(" ", separator(), " ");
    container.append(part);
  });
}

function branchRow(details: ThreadDetails): HTMLElement | null {
  if (!details.base || !details.head) return null;
  const row = document.createElement("div");
  row.style.cssText = "display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0";
  row.append(
    codeChip(details.base),
    span("←", "font-size:11px;color:var(--text-3)"),
    codeChip(details.head),
  );
  return row;
}

function statsRow(details: ThreadDetails): HTMLElement | null {
  const { additions, deletions, changedFiles } = details;
  if (additions === null || deletions === null || changedFiles === null) return null;
  const row = document.createElement("div");
  row.style.cssText = "display:flex;align-items:center;gap:8px;font-size:11px";
  row.append(
    span(`+${additions}`, "color:var(--diff-add);font-weight:600"),
    span(`-${deletions}`, "color:var(--diff-del);font-weight:600"),
    span(t("editor.github.files", { count: changedFiles }), "color:var(--text-3)"),
  );
  return row;
}

export function renderPrInfo(container: HTMLElement, details: ThreadDetails): void {
  container.replaceChildren();
  if (details.kind !== "pr") {
    container.style.display = "none";
    return;
  }
  const rows = [branchRow(details), statsRow(details)].filter(
    (row): row is HTMLElement => row !== null,
  );
  container.style.display = rows.length > 0 ? "flex" : "none";
  container.append(...rows);
}

export function timeText(details: ThreadDetails): string {
  const day = (value: string | null): string => (value ? value.slice(0, 10) : "");
  const parts: string[] = [];
  if (details.createdAt) {
    parts.push(t("editor.github.created", { date: day(details.createdAt) }));
  }
  if (details.mergedAt) {
    parts.push(t("editor.github.mergedAt", { date: day(details.mergedAt) }));
  } else if (details.updatedAt) {
    parts.push(t("editor.github.updated", { date: day(details.updatedAt) }));
  }
  return parts.join(" · ");
}
