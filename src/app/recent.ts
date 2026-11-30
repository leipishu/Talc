import type { ModeId } from "./modes/types";

const KEY = "talc.recent";
const MAX = 5;

type Recent = Partial<Record<ModeId, string[]>>;

function read(): Recent {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Recent;
  } catch {
    return {};
  }
}

export function recentFor(id: ModeId): string[] {
  return read()[id] ?? [];
}

export function remember(id: ModeId, path: string): void {
  if (!path) return;
  const store = read();
  const list = store[id] ?? [];
  store[id] = [path, ...list.filter((item) => item !== path)].slice(0, MAX);
  window.localStorage.setItem(KEY, JSON.stringify(store));
}

export function lastOpened(): { id: ModeId; path: string } | null {
  const store = read();
  for (const id of ["blog", "notes", "simple"] as const) {
    const path = store[id]?.[0];
    if (path) return { id, path };
  }
  return null;
}
