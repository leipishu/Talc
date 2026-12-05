import { createSignal } from "solid-js";

/** 日记首次开启面板。`offset` 是用户点的那一天（今日 0、昨日 -1…），
 *  开启之后直接打开那一天，不必再点一次。 */

export const [dailySetupOffset, setDailySetupOffset] = createSignal<number | null>(null);

export function openDailySetup(offset: number): void {
  setDailySetupOffset(offset);
}

export function closeDailySetup(): void {
  setDailySetupOffset(null);
}
