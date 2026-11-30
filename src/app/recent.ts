import type { Route } from "./store";

const KEY = "talc.recent";
const MAX = 5;

type Recent = Partial<Record<Exclude<Route, "home">, string[]>>;

function read(): Recent {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Recent;
  } catch {
    return {};
  }
}

export function recentFor(route: Exclude<Route, "home">): string[] {
  return read()[route] ?? [];
}

export function remember(route: Route, root: string): void {
  if (route === "home" || !root) return;
  const store = read();
  const list = store[route] ?? [];
  const next = [root, ...list.filter((item) => item !== root)].slice(0, MAX);
  store[route] = next;
  window.localStorage.setItem(KEY, JSON.stringify(store));
}

export function lastRoot(): { route: Exclude<Route, "home">; root: string } | null {
  const store = read();
  for (const route of ["blog", "notes", "simple"] as const) {
    const root = store[route]?.[0];
    if (root) return { route, root };
  }
  return null;
}
