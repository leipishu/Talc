import { createSignal } from "solid-js";

export interface Capabilities {
  graph: boolean;
  templates: boolean;
  bookmarks: boolean;
  daily: boolean;
}

const KEY = "talc.capabilities.v1";

const DEFAULTS: Capabilities = {
  graph: true,
  templates: true,
  bookmarks: true,
  daily: true,
};

function read(): Capabilities {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Partial<Capabilities>;
    return {
      graph: raw.graph !== false,
      templates: raw.templates !== false,
      bookmarks: raw.bookmarks !== false,
      daily: raw.daily !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

const [capabilities, setCapabilities] = createSignal<Capabilities>(read());

export { capabilities };

export function setCapability(id: keyof Capabilities, enabled: boolean): void {
  const next = { ...capabilities(), [id]: enabled };
  setCapabilities(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 配额不足时只影响本次会话
  }
}
