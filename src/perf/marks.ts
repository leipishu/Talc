/** 前端性能埋点。
 *
 *  只在三种情况下生效：开发构建、URL 带 `?profile=1`、或 localStorage 里
 *  `talc.perf=1`。生产默认是空实现，调用点不需要判断——每键路径上多一个
 *  `if (!enabled)` 的代价可以忽略，换来的是埋点不会散落成条件编译。
 *
 *  用法：
 *    mark("notes:route");
 *    measure("notes:mount", "notes:route");
 *    await spanAsync("notes:index-open", () => api.openIndex(root));
 *
 *  命中率高的长任务由 PerformanceObserver 自动收集；控制台里 `talcPerf.report()`
 *  打印当前快照。 */

interface PerfRecord {
  name: string;
  ms: number;
}

interface LongTaskStats {
  count: number;
  totalMs: number;
  maxMs: number;
}

interface PerfSnapshot {
  enabled: boolean;
  measures: PerfRecord[];
  longTasks: LongTaskStats;
}

const params = new URLSearchParams(window.location.search);
const enabled =
  import.meta.env.DEV ||
  params.get("profile") === "1" ||
  window.localStorage.getItem("talc.perf") === "1";

const records: PerfRecord[] = [];
const longTasks: LongTaskStats = { count: 0, totalMs: 0, maxMs: 0 };
let observer: PerformanceObserver | undefined;

function record(name: string, ms: number): void {
  records.push({ name, ms: Number(ms.toFixed(2)) });
  // 埋点会随会话一直累积；超出一屏的量级就丢掉最早的，避免自己变成内存问题
  if (records.length > 500) records.shift();
}

/** 打一个起点。返回时间戳，方便和 `measureFrom` 配合避开全局 mark 重名。 */
export function mark(name: string): number | null {
  if (!enabled) return null;
  performance.mark(name);
  return performance.now();
}

/** 从页面时间原点量到现在：启动指标不能用 app:boot 当起点，
 *  那之前还有模块求值。 */
export function measureFromOrigin(name: string): number | null {
  if (!enabled) return null;
  const ms = performance.now();
  performance.measure(name);
  record(name, ms);
  return ms;
}

/** 从名为 `from` 的 mark 量到现在。 */
export function measure(name: string, from: string): number | null {
  if (!enabled) return null;
  const start = performance.getEntriesByName(from, "mark").at(-1);
  if (!start) return null;
  const ms = performance.now() - start.startTime;
  performance.measure(name, from);
  record(name, ms);
  return ms;
}

/** 同步代码块计时，异常照常抛出。 */
export function span<T>(name: string, run: () => T): T {
  if (!enabled) return run();
  const start = performance.now();
  try {
    return run();
  } finally {
    record(name, performance.now() - start);
  }
}

/** 异步代码块计时（IPC 往返用这个），失败也算耗时。 */
export async function spanAsync<T>(name: string, run: () => Promise<T>): Promise<T> {
  if (!enabled) return run();
  const start = performance.now();
  try {
    return await run();
  } finally {
    record(name, performance.now() - start);
  }
}

function startLongTasks(): void {
  if (!enabled || observer) return;
  if (!("PerformanceObserver" in window)) return;
  const supported = PerformanceObserver.supportedEntryTypes ?? [];
  if (!supported.includes("longtask")) return;

  observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      longTasks.count += 1;
      longTasks.totalMs += entry.duration;
      longTasks.maxMs = Math.max(longTasks.maxMs, entry.duration);
    }
  });
  try {
    observer.observe({ entryTypes: ["longtask"] });
  } catch {
    // 浏览器不支持时静默关闭，埋点不该影响应用
    observer = undefined;
  }
}

/** 当前快照：耗时明细 + 长任务统计。 */
export function perfSnapshot(): PerfSnapshot {
  return {
    enabled,
    measures: [...records],
    longTasks: { ...longTasks },
  };
}

/** 控制台入口：按耗时倒序列出最近一次的值。 */
export function perfReport(): PerfSnapshot {
  const snapshot = perfSnapshot();
  if (!enabled) {
    console.warn("[perf] 埋点未开启：开发构建、?profile=1 或 localStorage talc.perf=1");
    return snapshot;
  }
  const rows = [...snapshot.measures].sort((a, b) => b.ms - a.ms).slice(0, 20);
  for (const row of rows) console.warn(`[perf] ${row.name.padEnd(28)} ${row.ms.toFixed(1)}ms`);
  const { count, totalMs, maxMs } = snapshot.longTasks;
  if (count > 0) {
    console.warn(
      `[perf] 长任务 ${count} 次，合计 ${totalMs.toFixed(0)}ms，最长 ${maxMs.toFixed(0)}ms`,
    );
  }
  return snapshot;
}

declare global {
  interface Window {
    talcPerf?: { report: typeof perfReport; snapshot: typeof perfSnapshot };
  }
}

if (enabled) {
  startLongTasks();
  window.talcPerf = { report: perfReport, snapshot: perfSnapshot };
}
