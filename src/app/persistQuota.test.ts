import { describe, expect, it } from "vitest";
import { QUOTA_WARN_INTERVAL_MS, shouldWarnQuota } from "./quotaThrottle";

describe("shouldWarnQuota", () => {
  it("首次失败立刻告警", () => {
    expect(shouldWarnQuota(1_000, Number.NEGATIVE_INFINITY)).toBe(true);
  });

  it("窗口内的连续失败不重复弹提示", () => {
    expect(shouldWarnQuota(1_000 + QUOTA_WARN_INTERVAL_MS - 1, 1_000)).toBe(false);
  });

  it("超过节流窗口后允许再次告警", () => {
    expect(shouldWarnQuota(1_000 + QUOTA_WARN_INTERVAL_MS, 1_000)).toBe(true);
  });
});
