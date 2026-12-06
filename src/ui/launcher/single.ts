import { createSignal } from "solid-js";

export type SingleKind = "note" | "blog";

interface Bindings {
  note: string | null;
  blog: string | null;
}

const KEY = "talc.launcher.single.v1";

function read(): Bindings {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Bindings> | null;
    return {
      note: typeof raw?.note === "string" && raw.note ? raw.note : null,
      blog: typeof raw?.blog === "string" && raw.blog ? raw.blog : null,
    };
  } catch {
    return { note: null, blog: null };
  }
}

const [bindings, setBindings] = createSignal<Bindings>(read());

export function singleRoot(kind: SingleKind): string | null {
  return bindings()[kind];
}

export function setSingleRoot(kind: SingleKind, root: string): void {
  const next = { ...bindings(), [kind]: root };
  setBindings(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 配额不足时只影响本次会话
  }
}
