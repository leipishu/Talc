import { createSignal } from "solid-js";
import { setWorkspace } from "../store/workspace";
import { resetTour } from "./tourStore";

const KEY = "talc.onboarding.v1";

function read(): boolean {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as { done?: unknown };
    return raw.done === true;
  } catch {
    return false;
  }
}

export const [onboardingDone, setOnboardingDone] = createSignal(read());

/** 「新建笔记库」的请求。启动台的卡片、顶栏的加号、设置里的重放引导都走它：
 *  向导只有一个入口，不存在"第二次建库"另写一套表单的情况。
 *  与 `onboardingDone` 分开是因为它们回答的不是同一个问题——一个是"第一次来吗"，
 *  一个是"现在要建一个吗"。 */
const [createRequested, setCreateRequested] = createSignal(false);

export { createRequested };

export function requestVaultCreate(): void {
  setCreateRequested(true);
}

export function cancelVaultCreate(): void {
  setCreateRequested(false);
}

export function markOnboardingDone(): void {
  setOnboardingDone(true);
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ done: true, version: 1 }));
  } catch {
    // 隐私模式/配额不足：本次会话内不再打扰
  }
}

/** 设置里的“重放新手引导”：下次进入笔记模式重新走向导。 */
export function replayOnboarding(): void {
  setOnboardingDone(false);
  // 重来一遍就等于新机器：新库建好后功能导览也要重新走
  resetTour();
  setWorkspace("vault", null);
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // 忽略
  }
}
