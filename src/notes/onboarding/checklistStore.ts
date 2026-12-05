import { createSignal } from "solid-js";
import { workspace } from "../store/workspace";

export type ChecklistId = "note" | "link" | "daily" | "search" | "graph";

export interface ChecklistState {
  done: ChecklistId[];
  dismissed: boolean;
}

const KEY = "talc.onboarding.checklist.v1";
const EMPTY: ChecklistState = { done: [], dismissed: false };

function read(): Record<string, ChecklistState> {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, ChecklistState>;
  } catch {
    return {};
  }
}

const [states, setStates] = createSignal<Record<string, ChecklistState>>(read());

function persist(next: Record<string, ChecklistState>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 忽略配额错误
  }
}

export function checklistState(): ChecklistState {
  const root = workspace.vault;
  if (!root) return EMPTY;
  const state = states()[root];
  return {
    done: Array.isArray(state?.done) ? state.done : [],
    dismissed: state?.dismissed === true,
  };
}

export function markChecklist(id: ChecklistId): void {
  const root = workspace.vault;
  if (!root) return;
  const current = checklistState();
  if (current.done.includes(id)) return;
  const next = { ...states(), [root]: { ...current, done: [...current.done, id] } };
  setStates(next);
  persist(next);
}

export function dismissChecklist(): void {
  const root = workspace.vault;
  if (!root) return;
  const next = { ...states(), [root]: { ...checklistState(), dismissed: true } };
  setStates(next);
  persist(next);
}

export function resetChecklist(): void {
  const root = workspace.vault;
  if (!root) return;
  const next = { ...states(), [root]: { ...EMPTY } };
  setStates(next);
  persist(next);
}
