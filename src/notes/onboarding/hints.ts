import { createSignal } from "solid-js";

export type HintId = "link" | "backlinks" | "graph";

const KEY = "talc.hints.v1";

function read(): Record<string, boolean> {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

const [hidden, setHidden] = createSignal<Record<string, boolean>>(read());

export function hintHidden(id: HintId): boolean {
  return hidden()[id] === true;
}

export function dismissHint(id: HintId): void {
  const next = { ...hidden(), [id]: true };
  setHidden(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 忽略配额错误
  }
}
