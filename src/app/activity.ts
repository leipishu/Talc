import { createStore } from "solid-js/store";
import type { ModeId } from "./modes/types";
import { countWords } from "./text";
import { workspaceId } from "./workspaces";

/** 每个工作区每天写了多少字。只做本地累计：工作区详情读自己的桶，
 *  写作记录页与状态栏读全部工作区的汇总。
 *
 *  记录的是「保存时相对上次保存的正向字数差」：删改不会倒扣，
 *  这样热力图表达的是「这天写了多少」，而不是「文档净增多少」。 */
export interface ActivityState {
  workspaces: Record<string, Record<string, number>>;
  /** 旧版全局数据没有工作区归属，只计入总览，不摊到具体工作区 */
  legacy: Record<string, number>;
}

const KEY = "talc.activity.v2";
const LEGACY_KEY = "talc.activity.v1";
const KEEP_DAYS = 365;

export function dayKey(ts: number): string {
  const date = new Date(ts);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function cleanDays(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "number" && value > 0) out[key] = value;
  }
  return out;
}

function readRaw(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null") as unknown;
  } catch {
    return null;
  }
}

function read(): ActivityState {
  const raw = readRaw(KEY);
  if (raw && typeof raw === "object") {
    const row = raw as Record<string, unknown>;
    const workspaces: Record<string, Record<string, number>> = {};
    if (row.workspaces && typeof row.workspaces === "object") {
      for (const [key, value] of Object.entries(row.workspaces as Record<string, unknown>)) {
        const days = cleanDays(value);
        if (Object.keys(days).length > 0) workspaces[key] = days;
      }
    }
    return { workspaces, legacy: cleanDays(row.legacy) };
  }
  return { workspaces: {}, legacy: cleanDays(readRaw(LEGACY_KEY)) };
}

function prune(days: Record<string, number>, cutoff: string): Record<string, number> {
  let changed = false;
  const out: Record<string, number> = {};
  for (const [day, words] of Object.entries(days)) {
    if (day >= cutoff) out[day] = words;
    else changed = true;
  }
  return changed ? out : days;
}

const [state, setState] = createStore<ActivityState>(read());

function persist(): void {
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ workspaces: state.workspaces, legacy: state.legacy }),
    );
  } catch {
    // 配额不足时只影响本次会话
  }
}

/** 不传 key 返回全部工作区汇总（含 legacy），供写作记录页与状态栏使用。 */
export function activityDays(key?: string): Record<string, number> {
  if (key) return state.workspaces[key] ?? {};
  const out: Record<string, number> = { ...state.legacy };
  for (const days of Object.values(state.workspaces)) {
    for (const [day, words] of Object.entries(days)) out[day] = (out[day] ?? 0) + words;
  }
  return out;
}

export function wordsOn(day: string, key?: string): number {
  if (key) return state.workspaces[key]?.[day] ?? 0;
  let total = state.legacy[day] ?? 0;
  for (const days of Object.values(state.workspaces)) total += days[day] ?? 0;
  return total;
}

/** 保存时调用：只记正向增量，0 或负数直接忽略。 */
export function recordWriting(
  mode: ModeId,
  root: string | null | undefined,
  before: string,
  after: string,
): void {
  const delta = countWords(after) - countWords(before);
  if (delta <= 0 || !root) return;
  const key = workspaceId(mode, root);
  const today = dayKey(Date.now());
  const cutoff = dayKey(Date.now() - KEEP_DAYS * 86_400_000);
  const previous = state.workspaces[key] ?? {};
  const next = prune({ ...previous, [today]: (previous[today] ?? 0) + delta }, cutoff);
  setState("workspaces", key, next);
  const legacy = prune(state.legacy, cutoff);
  if (legacy !== state.legacy) setState("legacy", legacy);
  persist();
}

/** 一段时间内的总字数：传 key 统计单个工作区，不传统计全部工作区。 */
export function wordsSince(days: number, key?: string): number {
  const from = dayKey(Date.now() - (days - 1) * 86_400_000);
  const bucket = key ? (state.workspaces[key] ?? {}) : activityDays();
  let total = 0;
  for (const [day, words] of Object.entries(bucket)) {
    if (day >= from) total += words;
  }
  return total;
}
