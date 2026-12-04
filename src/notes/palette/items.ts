import type { NoteBrief } from "../../ipc/notes";
import { t } from "../../i18n";
import { openPath } from "../links/open";
import { notesCommands } from "./commands";
import { bestScore } from "./fuzzy";

/** 面板里的候选项。笔记与命令都归一到这个形状，列表渲染只认它。 */

export interface PaletteItem {
  id: string;
  label: string;
  detail?: string;
  group?: string;
  run: (options: { split: boolean }) => void;
}

export function toNoteItem(brief: NoteBrief): PaletteItem {
  return {
    id: brief.path,
    label: brief.title,
    detail: brief.path,
    run: (options) => void openPath(brief.path, 1, { split: options.split }),
  };
}

export function rankNotes(list: NoteBrief[], needle: string): NoteBrief[] {
  if (!needle) return list;
  const tag = needle.startsWith("#") ? needle.slice(1).toLowerCase() : null;
  const scored: { brief: NoteBrief; score: number }[] = [];

  for (const brief of list) {
    if (tag !== null) {
      const hit = brief.tags.some((item) => {
        const lower = item.toLowerCase();
        return lower === tag || lower.startsWith(`${tag}/`);
      });
      if (hit) scored.push({ brief, score: 1 });
      continue;
    }
    const score = bestScore(brief.title, brief.aliases, brief.path, needle);
    if (score !== null) scored.push({ brief, score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 40)
    .map((item) => item.brief);
}

/** 空查询先给"最近打开"，不够再按文件名补齐——打开面板就能回上一篇。 */
export function initialNotes(list: NoteBrief[], order: string[]): NoteBrief[] {
  const byPath = new Map(list.map((item) => [item.path, item]));
  const picked: NoteBrief[] = [];
  for (const path of order.slice(0, 20)) {
    const brief = byPath.get(path);
    if (brief) picked.push(brief);
  }
  if (picked.length >= 12) return picked;
  return [
    ...picked,
    ...list.filter((item) => !order.includes(item.path)).slice(0, 12 - picked.length),
  ];
}

export function noteItems(list: NoteBrief[], order: string[], needle: string): PaletteItem[] {
  const base = needle ? list : initialNotes(list, order);
  return rankNotes(base, needle).map(toNoteItem);
}

const USAGE_KEY = "talc.notes.commands.v1";

function usage(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(USAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function bumpUsage(id: string): void {
  const counts = usage();
  counts[id] = Math.min((counts[id] ?? 0) + 1, 50);
  try {
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(counts));
  } catch {
    // 配额不足就只影响排序，不影响功能
  }
}

export function commandItems(needle: string): PaletteItem[] {
  const used = usage();
  const all = notesCommands().map((command) => ({
    id: command.id,
    label: t(command.label),
    detail: command.hint,
    group: t(command.group),
    run: () => {
      bumpUsage(command.id);
      command.run();
    },
  }));

  if (!needle) {
    // 空查询：用过的排前面，其余保持命令表顺序
    return [...all].sort((a, b) => (used[b.id] ?? 0) - (used[a.id] ?? 0));
  }

  const scored: { item: PaletteItem; score: number }[] = [];
  for (const item of all) {
    const base = bestScore(item.label, [], item.detail ?? "", needle);
    if (base === null) continue;
    // 最近用过的加一点权重，但不足以让"完全不匹配"的命令冒出来
    scored.push({ item, score: base + (used[item.id] ?? 0) });
  }
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.item);
}
