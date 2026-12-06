import { createStore } from "solid-js/store";
import { countWords } from "./text";

/** 每天写了多少字。只做本地累计：热力图与日历读它，不参与任何同步。
 *
 *  记录的是「保存时相对上次保存的正向字数差」：删改不会倒扣，
 *  这样热力图表达的是「这天写了多少」，而不是「文档净增多少」。 */
export interface ActivityState {
  days: Record<string, number>;
}

const KEY = "talc.activity.v1";
const KEEP_DAYS = 365;

export function dayKey(ts: number): string {
  const date = new Date(ts);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function read(): Record<string, number> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as unknown;
    if (!raw || typeof raw !== "object") return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === "number" && value > 0) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

const [state, setState] = createStore<ActivityState>({ days: read() });

export function activityDays(): Record<string, number> {
  return state.days;
}

export function wordsOn(day: string): number {
  return state.days[day] ?? 0;
}

/** 保存时调用：只记正向增量，0 或负数直接忽略。 */
export function recordWriting(before: string, after: string): void {
  const delta = countWords(after) - countWords(before);
  if (delta <= 0) return;
  const today = dayKey(Date.now());
  const days = { ...state.days, [today]: (state.days[today] ?? 0) + delta };
  // 只留一年：日历与热力图都看不到更早的
  const cutoff = dayKey(Date.now() - KEEP_DAYS * 86_400_000);
  for (const day of Object.keys(days)) if (day < cutoff) delete days[day];
  setState("days", days);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(days));
  } catch {
    // 配额不足时只影响本次会话
  }
}

/** 一段时间内的总字数：首页卡片用它说「最近写了多少」。 */
export function wordsSince(days: number): number {
  const from = dayKey(Date.now() - (days - 1) * 86_400_000);
  let total = 0;
  for (const [day, words] of Object.entries(state.days)) {
    if (day >= from) total += words;
  }
  return total;
}
