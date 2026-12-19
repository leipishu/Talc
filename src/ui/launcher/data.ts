import { MODE_IDS, type ModeId } from "../../app/modes/types";
import { parentOf, relativeTo } from "../../app/paths";
import { workspaceKey, type WorkspaceEntry } from "../../app/workspaces";
import { locale, t } from "../../i18n";

/** 工作台的活动栏筛选：主页、三种模式、收藏与写作记录共用这一个来源。 */
export type Filter = "all" | ModeId | "pinned" | "writing";

export const FILTERS: Filter[] = ["all", "pinned", ...MODE_IDS];

/** 相对时间交给 Intl：中文「昨天」、英文「yesterday」都由平台给，不用维护一份词表。 */
export function ago(ts: number): string {
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const minutes = Math.round((ts - Date.now()) / 60_000);
  if (minutes > -1) return rtf.format(0, "second");
  if (minutes > -60) return rtf.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours > -24) return rtf.format(hours, "hour");
  const days = Math.round(hours / 24);
  if (days > -7) return rtf.format(days, "day");
  if (days > -35) return rtf.format(Math.round(days / 7), "week");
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
  // 简单模式的条目本身就是那一篇：第二行给目录，别再重复一次文件名
  if (entry.mode === "simple") return parentOf(entry.root);
  if (!entry.lastDoc) return t("launcher.blank");
  return relativeTo(entry.root, entry.lastDoc) || entry.lastDoc;
}

export function tabsOf(entry: WorkspaceEntry): string {
  return entry.tabs > 0 ? t("launcher.tabs", { count: entry.tabs }) : t("launcher.blank");
}

export function metaOf(entry: WorkspaceEntry): string {
  // 简单模式的条目就是一篇文件，"几个标签"在这里没有意义，只留时间
  if (entry.mode === "simple") return ago(entry.lastUsed);
  return t("launcher.rowMeta", { tabs: tabsOf(entry), time: ago(entry.lastUsed) });
}

export function openLabel(mode: ModeId): string {
  if (mode === "blog") return t("launcher.openRepo");
  if (mode === "notes") return t("launcher.openVault");
  // 简单模式的单位是文件，只有"打开文件"
  return t("cmd.openFile");
}

/** 「新建」卡里每一行右侧的动作说明：三行都不是"打开"。 */
export function createLabel(mode: ModeId): string {
  if (mode === "blog") return t("launcher.fromFramework");
  if (mode === "notes") return t("launcher.newVault");
  return t("launcher.blankDoc");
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
    if (filter === "writing") return false;
    if (filter === "pinned" && !entry.pinned) return false;
    if (filter !== "all" && filter !== "pinned" && entry.mode !== filter) return false;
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

/** 继续写不参与搜索：搜索的是仓库名，不该把「继续」整块藏掉。 */
export function isLatestVisible(latest: WorkspaceEntry | null, filter: Filter): boolean {
  if (!latest) return false;
  if (filter === "all") return true;
  if (filter === "pinned") return latest.pinned;
  if (filter === "writing") return false;
  return latest.mode === filter;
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
