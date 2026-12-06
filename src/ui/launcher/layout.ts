import { t } from "../../i18n";
import { workspaceKey, type WorkspaceEntry } from "../../app/workspaces";

/** 启动台是显式坐标的 4 列网格：卡片记 x/y，拖动才能落进任意空格。 */
export const COLS = 4;

export interface CardLayout {
  id: string;
  w: number;
  h: number;
  x: number;
  y: number;
}

export interface WidgetDef {
  id: string;
  title: () => string;
  sizes: Array<[number, number]>;
}

/** 可以从浮岛添加的组件。工作区卡片由历史自动生成，不在这里。 */
export const WIDGETS: WidgetDef[] = [
  {
    id: "continue",
    title: () => t("launcher.resume"),
    sizes: [
      [2, 2],
      [4, 2],
    ],
  },
  {
    id: "single-note",
    title: () => t("launcher.singleNote"),
    sizes: [
      [1, 2],
      [2, 2],
    ],
  },
  {
    id: "single-blog",
    title: () => t("launcher.singleBlog"),
    sizes: [
      [1, 2],
      [2, 2],
    ],
  },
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

function overlaps(a: CardLayout, b: CardLayout): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function fits(items: CardLayout[], x: number, y: number, w: number, h: number): boolean {
  if (x < 0 || y < 0 || x + w > COLS) return false;
  return !items.some((item) => overlaps({ id: "", w, h, x, y }, item));
}

/** 从 fromY 开始按行优先找第一个能放下的位置。 */
export function firstFit(
  items: CardLayout[],
  w: number,
  h: number,
  fromY = 0,
): { x: number; y: number } {
  for (let y = fromY; y < 400; y++) {
    for (let x = 0; x <= COLS - w; x++) {
      if (fits(items, x, y, w, h)) return { x, y };
    }
  }
  return { x: 0, y: fromY };
}

/** 按当前顺序重新排布：只用于默认布局与旧数据迁移。 */
function pack(items: Array<{ id: string; w: number; h: number }>): CardLayout[] {
  const out: CardLayout[] = [];
  for (const item of items) {
    const spot = firstFit(out, item.w, item.h);
    out.push({ ...item, ...spot });
  }
  return out;
}

function latestId(entries: WorkspaceEntry[]): string | null {
  if (entries.length === 0) return null;
  const latest = [...entries].sort((a, b) => b.lastUsed - a.lastUsed)[0];
  return wsCardId(latest);
}

export function defaultLayout(entries: WorkspaceEntry[]): CardLayout[] {
  const skip = latestId(entries);
  return pack([
    { id: "continue", w: 2, h: 2 },
    ...entries
      .filter((entry) => wsCardId(entry) !== skip)
      .map((entry) => ({ id: wsCardId(entry), w: 1, h: 1 })),
    { id: "quick", w: 1, h: 1 },
    { id: "open", w: 1, h: 2 },
    { id: "favorites", w: 1, h: 2 },
    { id: "calendar", w: 2, h: 2 },
    { id: "clock", w: 1, h: 1 },
  ]);
}

/** 让布局跟上历史：新仓库补在第一个空位，删掉的仓库连同卡片一起消失。 */
export function reconcile(layout: CardLayout[], entries: WorkspaceEntry[]): CardLayout[] {
  const known = new Set(entries.map(wsCardId));
  // 继续写已经代表最近一个仓库：不再重复放一张同仓库的小卡
  const skip = layout.some((item) => item.id === "continue") ? latestId(entries) : null;
  const seen = new Set<string>();
  const out = layout.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    if (item.id === "continue") return true;
    if (item.id.startsWith("ws:")) {
      if (skip && item.id === skip) return false;
      return known.has(item.id);
    }
    return Boolean(widgetDef(item.id));
  });
  const present = new Set(out.map((item) => item.id));
  for (const entry of entries) {
    const id = wsCardId(entry);
    if (skip && id === skip) continue;
    if (present.has(id)) continue;
    out.push({ id, w: 1, h: 1, ...firstFit(out, 1, 1) });
    present.add(id);
  }
  return out;
}

/** 把卡片放到指定格子；同尺寸互换，其余碰撞的卡片向下让位。 */
export function placeAt(items: CardLayout[], id: string, x: number, y: number): CardLayout[] {
  const moving = items.find((item) => item.id === id);
  if (!moving) return items;
  const target: CardLayout = {
    ...moving,
    x: Math.max(0, Math.min(x, COLS - moving.w)),
    y: Math.max(0, y),
  };
  const others = items.filter((item) => item.id !== id);
  const hits = others.filter((item) => overlaps(target, item));

  if (hits.length === 1 && hits[0].w === moving.w && hits[0].h === moving.h) {
    const hit = hits[0];
    return items.map((item) => {
      if (item.id === id) return { ...item, x: hit.x, y: hit.y };
      if (item.id === hit.id) return { ...item, x: moving.x, y: moving.y };
      return item;
    });
  }

  let placed = [...others];
  for (const hit of hits) {
    const current = placed.find((item) => item.id === hit.id);
    if (!current) continue;
    const spot = firstFit(
      placed.filter((item) => item.id !== hit.id),
      current.w,
      current.h,
      target.y + target.h,
    );
    placed = placed.map((item) => (item.id === hit.id ? { ...item, ...spot } : item));
  }
  return items.map((item) => {
    if (item.id === id) return target;
    return placed.find((row) => row.id === item.id) ?? item;
  });
}

export function withSize(items: CardLayout[], id: string, w: number, h: number): CardLayout[] {
  const item = items.find((row) => row.id === id);
  if (!item) return items;
  const resized = items.map((row) => (row.id === id ? { ...row, w, h } : row));
  return placeAt(resized, id, item.x, item.y);
}

export function addWidget(items: CardLayout[], id: string): CardLayout[] {
  const def = widgetDef(id);
  if (!def) return items;
  const [w, h] = def.sizes[0];
  return [...items, { id, w, h, ...firstFit(items, w, h) }];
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
      out.push({
        id: row.id,
        w: typeof row.w === "number" ? Math.min(4, Math.max(1, row.w)) : 1,
        h: typeof row.h === "number" ? Math.min(3, Math.max(1, row.h)) : 1,
        x: typeof row.x === "number" ? row.x : -1,
        y: typeof row.y === "number" ? row.y : -1,
      });
    }
    if (out.length === 0) return null;
    const unique = out.filter(
      (item, index) => out.findIndex((row) => row.id === item.id) === index,
    );
    // 旧版本只有顺序没有坐标：整份重排一次
    return unique.some((item) => item.x < 0 || item.y < 0) ? pack(unique) : unique;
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
