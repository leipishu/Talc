interface StoredCallback {
  fn: (payload: unknown) => void;
  once: boolean;
}

interface EventListenerEntry {
  event: string;
  eventId: number;
  handlerId: number;
}

const callbacks = new Map<number, StoredCallback>();
const listeners = new Map<number, EventListenerEntry>();
let nextCallbackId = 1;
let nextEventId = 1000;

export function transformCallback(callback: (payload: unknown) => void, once = false): number {
  const id = nextCallbackId++;
  callbacks.set(id, { fn: callback, once });
  return id;
}

export function unregisterCallback(id: number): void {
  callbacks.delete(id);
}

export function runCallback(id: number, payload: unknown): void {
  const entry = callbacks.get(id);
  if (!entry) return;
  entry.fn(payload);
  if (entry.once) callbacks.delete(id);
}

export function registerEventListener(event: string, handlerId: number): number {
  const eventId = nextEventId++;
  listeners.set(eventId, { event, eventId, handlerId });
  return eventId;
}

export function unregisterEventListener(_event: string, eventId: number): void {
  listeners.delete(eventId);
}

export function emitDemoEvent(event: string, payload: unknown): void {
  for (const item of listeners.values()) {
    if (item.event !== event) continue;
    runCallback(item.handlerId, { event, id: item.eventId, payload });
  }
}
