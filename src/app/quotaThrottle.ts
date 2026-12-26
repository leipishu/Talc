/** 配额告警节流窗口：每次输入都会触发持久化，不能每条失败都弹一次。 */
export const QUOTA_WARN_INTERVAL_MS = 30_000;

/** 是否到了可以再弹一次配额告警的时候（纯函数，便于单测）。 */
export function shouldWarnQuota(now: number, last: number): boolean {
  return now - last >= QUOTA_WARN_INTERVAL_MS;
}
