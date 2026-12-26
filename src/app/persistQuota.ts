import { shouldWarnQuota } from "./quotaThrottle";
import { showToast } from "./store";

let lastWarnAt = Number.NEGATIVE_INFINITY;

/** localStorage 写满时的提示：草稿没能落进本地备份，不能静默失败。
 *  静默吞掉会让用户以为会话已经备份，重启后未保存内容凭空消失。
 *  节流到每 30 秒一次，避免每次输入触发持久化都弹一条。 */
export function warnPersistQuota(message: string): void {
  const now = Date.now();
  if (!shouldWarnQuota(now, lastWarnAt)) return;
  lastWarnAt = now;
  showToast(message);
}
