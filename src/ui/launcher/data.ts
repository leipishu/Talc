import { MODE_IDS, type ModeId } from "../../app/modes/types";
import { relativeTo } from "../../app/paths";
import { workspaceKey, type WorkspaceEntry } from "../../app/workspaces";
import { locale, t } from "../../i18n";

export type Filter = "all" | ModeId;

export const FILTERS: Filter[] = ["all", ...MODE_IDS];

/** 相对时间：只做到「周」，再久就给日期，避免「37 天前」这种没人算得清的字。 */
export function ago(ts: number): string {
  const minutes = Math.round((Date.now() - ts) / 60_000);
  if (minutes < 1) return t("time.now");
  if (minutes < 60) return t("time.minutes", { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("time.hours", { count: hours });
  const days = Math.round(hours / 24);
  if (days === 1) return t("time.yesterday");
  if (days < 7) return t("time.days", { count: days });
  const weeks = Math.round(days / 7);
  if (weeks < 5) return t("time.weeks", { count: weeks });
  return new Date(ts).toLocaleDateString(locale(), { month: "numeric", day: "numeric" });
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return t("launcher.night");
  if (hour < 11) return t("launcher.morning");
  if (hour < 14) return t("launcher.noon");
  if (hour < 18) return t("launcher.afternoon");
  return t("launcher.evening");
}

export function today(): string {
  const now = new Date();
  const md = now.toLocaleDateString(locale(), { month: "long", day: "numeric" });
  const wd = now.toLocaleDateString(locale(), { weekday: "long" });
  return `${md} ${wd}`;
}

export function docOf(entry: WorkspaceEntry): string {
  if (!entry.lastDoc) return t("launcher.blank");
  return relativeTo(entry.root, entry.lastDoc) || entry.lastDoc;
}

export function metaOf(entry: WorkspaceEntry): string {
  const tabs = entry.tabs > 0 ? t("launcher.tabs", { count: entry.tabs }) : t("launcher.blank");
  return t("launcher.rowMeta", { tabs, time: ago(entry.lastUsed) });
}

export function openLabel(mode: ModeId): string {
  if (mode === "blog") return t("launcher.openRepo");
  if (mode === "notes") return t("launcher.openVault");
  return t("launcher.openFolder");
}

export function compareEntries(a: WorkspaceEntry, b: WorkspaceEntry): number {
  return Number(b.pinned) - Number(a.pinned) || b.lastUsed - a.lastUsed;
}

export function filterEntries(
  list: WorkspaceEntry[],
  query: string,
  filter: Filter,
): WorkspaceEntry[] {
  const q = query.trim().toLowerCase();
  return list.filter((entry) => {
    if (filter !== "all" && entry.mode !== filter) return false;
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) ||
      entry.root.toLowerCase().includes(q) ||
      entry.lastDoc.toLowerCase().includes(q)
    );
  });
}

export function latestOf(list: WorkspaceEntry[], mode?: ModeId): WorkspaceEntry | null {
  return (
    [...list]
      .filter((entry) => !mode || entry.mode === mode)
      .sort((a, b) => b.lastUsed - a.lastUsed)[0] ?? null
  );
}

export function isLatestVisible(
  latest: WorkspaceEntry | null,
  visible: WorkspaceEntry[],
  filter: Filter,
): boolean {
  if (!latest) return false;
  if (filter !== "all" && latest.mode !== filter) return false;
  const key = workspaceKey(latest);
  return visible.some((entry) => workspaceKey(entry) === key);
}

export function excludeLatest(
  visible: WorkspaceEntry[],
  latest: WorkspaceEntry | null,
  shown: boolean,
): WorkspaceEntry[] {
  if (!shown || !latest) return visible;
  const key = workspaceKey(latest);
  return visible.filter((entry) => workspaceKey(entry) !== key);
}
