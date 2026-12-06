import { t } from "../../i18n";
import { workspaceKey, type WorkspaceEntry } from "../../app/workspaces";

/** 启动台的卡片布局：4 列网格，卡片按 w×h 占格。 */
export interface CardLayout {
  id: string;
  w: number;
  h: number;
}

export interface WidgetDef {
  id: string;
  title: () => string;
  sizes: Array<[number, number]>;
}

/** 可以从右下角浮岛添加的组件。工作区卡片由历史自动生成，不在这里。 */
export const WIDGETS: WidgetDef[] = [
  {
    id: "quick",
    title: () => t("launcher.quick"),
    sizes: [
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: "open",
    title: () => t("launcher.open"),
    sizes: [
      [1, 2],
      [2, 2],
    ],
  },
  {
    id: "favorites",
    title: () => t("launcher.favorites"),
    sizes: [
      [1, 2],
      [2, 2],
    ],
  },
  {
    id: "shortcuts",
    title: () => t("launcher.shortcuts"),
    sizes: [
      [1, 2],
      [2, 2],
    ],
  },
  {
    id: "calendar",
    title: () => t("launcher.calendar"),
    sizes: [
      [2, 2],
      [2, 3],
    ],
  },
  {
    id: "clock",
    title: () => t("launcher.clock"),
    sizes: [
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: "writing",
    title: () => t("launcher.writing"),
    sizes: [
      [2, 2],
      [4, 2],
    ],
  },
  {
    id: "commits",
    title: () => t("launcher.commits"),
    sizes: [
      [2, 2],
      [4, 2],
    ],
  },
];

const CONTINUE_SIZES: Array<[number, number]> = [
  [2, 2],
  [4, 2],
];
const WORKSPACE_SIZES: Array<[number, number]> = [
  [1, 1],
  [2, 1],
  [2, 2],
];

const KEY = "talc.launcher.cards.v1";

export function wsCardId(entry: WorkspaceEntry): string {
  return `ws:${workspaceKey(entry)}`;
}

export function sizesFor(id: string): Array<[number, number]> {
  if (id === "continue") return CONTINUE_SIZES;
  if (id.startsWith("ws:")) return WORKSPACE_SIZES;
  return WIDGETS.find((widget) => widget.id === id)?.sizes ?? [[1, 1]];
}

export function widgetDef(id: string): WidgetDef | undefined {
  return WIDGETS.find((widget) => widget.id === id);
}

export function defaultLayout(entries: WorkspaceEntry[]): CardLayout[] {
  return [
    { id: "continue", w: 2, h: 2 },
    ...entries.map((entry) => ({ id: wsCardId(entry), w: 1, h: 1 })),
    { id: "quick", w: 1, h: 1 },
    { id: "open", w: 1, h: 2 },
    { id: "favorites", w: 1, h: 2 },
    { id: "calendar", w: 2, h: 2 },
    { id: "writing", w: 2, h: 2 },
    { id: "commits", w: 2, h: 2 },
    { id: "clock", w: 1, h: 1 },
    { id: "shortcuts", w: 1, h: 2 },
  ];
}

/** 让布局跟上历史：新仓库补 1×1 卡片，删掉的仓库连同卡片一起消失。 */
export function reconcile(layout: CardLayout[], entries: WorkspaceEntry[]): CardLayout[] {
  const known = new Set(entries.map(wsCardId));
  const kept = layout.filter((item) => !item.id.startsWith("ws:") || known.has(item.id));
  const present = new Set(kept.map((item) => item.id));
  const added = entries
    .filter((entry) => !present.has(wsCardId(entry)))
    .map((entry) => ({ id: wsCardId(entry), w: 1, h: 1 }));
  if (added.length === 0) return kept;
  const lastWs = kept.map((item) => item.id.startsWith("ws:")).lastIndexOf(true);
  const at = lastWs < 0 ? kept.length : lastWs + 1;
  return [...kept.slice(0, at), ...added, ...kept.slice(at)];
}

export function withSize(items: CardLayout[], id: string, w: number, h: number): CardLayout[] {
  return items.map((item) => (item.id === id ? { ...item, w, h } : item));
}

/** 拖动排序：把 from 插到 to 前面。 */
export function moveCard(items: CardLayout[], from: string, to: string): CardLayout[] {
  if (from === to) return items;
  const source = items.find((item) => item.id === from);
  if (!source) return items;
  const rest = items.filter((item) => item.id !== from);
  const at = rest.findIndex((item) => item.id === to);
  if (at < 0) return items;
  return [...rest.slice(0, at), source, ...rest.slice(at)];
}

export function readLayout(): CardLayout[] | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as unknown;
    if (!Array.isArray(raw)) return null;
    const out: CardLayout[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      if (typeof row.id !== "string" || !row.id) continue;
      const w = typeof row.w === "number" ? Math.min(4, Math.max(1, row.w)) : 1;
      const h = typeof row.h === "number" ? Math.min(3, Math.max(1, row.h)) : 1;
      out.push({ id: row.id, w, h });
    }
    return out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function writeLayout(items: CardLayout[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // 配额不足时只影响本次会话
  }
}
