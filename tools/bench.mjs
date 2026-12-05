#!/usr/bin/env node
// 性能基准：跑 Rust 侧的索引/搜索/增量指标，对照 RFC-0007 §5.9 的预算。
//
//   node tools/bench.mjs                      # 默认 1 万篇，只报告
//   node tools/bench.mjs --enforce            # 超预算时退出码 1（CI 夜间用）
//   node tools/bench.mjs --baseline .perf/baseline.json --enforce
//   node tools/bench.mjs --update-baseline    # 把这次结果写成基线
//
// 夹具与构建都复用缓存；首次跑 release 编译会慢，属于一次性成本。

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** RFC-0007 §5.9 / issue #7 的硬预算：耗时是 p95（毫秒），内存是常驻 MB。 */
const BUDGETS = {
  buildMs: 3000,
  incrementalMs: 30,
  searchP95Ms: 80,
  memoryMb: 80,
};

/** 只在 Linux 有零依赖读法的指标：其他平台返回 null，跳过而不是判失败。 */
const OPTIONAL = new Set(["memoryMb"]);

/** 夜间允许超出预算 20% 再失败（RFC 的预算本身留了余量，runner 也有抖动）。 */
const BUDGET_TOLERANCE = 1.2;
const REGRESSION_RATIO = 1.2;

function parseArgs(argv) {
  const args = {
    notes: 10_000,
    dir: ".perf/fixture",
    enforce: false,
    json: ".perf/latest.json",
    baseline: null,
    updateBaseline: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--notes") args.notes = Number(argv[++i]);
    else if (arg === "--dir") args.dir = argv[++i];
    else if (arg === "--json") args.json = argv[++i];
    else if (arg === "--baseline") args.baseline = argv[++i];
    else if (arg === "--enforce") args.enforce = true;
    else if (arg === "--update-baseline") args.updateBaseline = true;
    else throw new Error(`未知参数：${arg}`);
  }
  if (!Number.isFinite(args.notes) || args.notes <= 0) throw new Error("--notes 必须是正整数");
  return args;
}

function run(args) {
  const started = Date.now();
  const result = spawnSync(
    "cargo",
    [
      "run",
      "--release",
      "--quiet",
      "-p",
      "talc-index",
      "--example",
      "bench",
      "--",
      "--notes",
      String(args.notes),
      "--dir",
      resolve(args.dir),
    ],
    { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" },
  );

  if (result.error) throw new Error(`无法启动 cargo：${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`bench 退出码 ${result.status}，见上面的 stderr`);
  }

  const lines = result.stdout.trim().split("\n").filter(Boolean);
  const last = lines.at(-1);
  if (!last) throw new Error("bench 没有输出 JSON");
  const payload = JSON.parse(last);
  payload.cargoSeconds = Number(((Date.now() - started) / 1000).toFixed(1));
  return payload;
}

function compare(metrics, budgets) {
  return Object.entries(budgets).map(([key, budget]) => {
    const value = metrics[key];
    return {
      key,
      value: typeof value === "number" ? Number(value.toFixed(2)) : null,
      budget,
      ok: typeof value === "number" ? value <= budget * BUDGET_TOLERANCE : OPTIONAL.has(key),
    };
  });
}

function regressions(metrics, baseline) {
  if (!baseline || !baseline.metrics) return [];
  return Object.keys(BUDGETS)
    .map((key) => {
      const before = baseline.metrics[key];
      const now = metrics[key];
      if (typeof before !== "number" || typeof now !== "number" || before <= 0) return null;
      const ratio = now / before;
      return { key, before, now, ratio, ok: ratio <= REGRESSION_RATIO };
    })
    .filter(Boolean);
}

function format(value) {
  return typeof value === "number" ? value.toFixed(1) : "—";
}

function unitOf(key) {
  return key.endsWith("Mb") ? "MB" : "ms";
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const payload = run(args);
  const checks = compare(payload.metrics, BUDGETS);
  const base =
    args.baseline && existsSync(args.baseline)
      ? JSON.parse(readFileSync(args.baseline, "utf8"))
      : null;
  const deltas = regressions(payload.metrics, base);

  console.log("");
  console.log("指标                实测      预算(+20%)   结果");
  for (const check of checks) {
    const unit = unitOf(check.key);
    console.log(
      `${check.key.padEnd(18)} ${format(check.value).padStart(8)}${unit} ${String(Math.round(check.budget * BUDGET_TOLERANCE)).padStart(6)}${unit}  ${check.ok ? "ok" : "超预算"}`,
    );
  }
  for (const delta of deltas) {
    console.log(
      `${delta.key} 相对基线 ${delta.before.toFixed(1)}ms → ${delta.now.toFixed(1)}ms（×${delta.ratio.toFixed(2)}）${delta.ok ? "" : " 超过 20%"}`,
    );
  }
  console.log(
    `夹具 ${payload.fixture.notes} 篇 / ${payload.metrics.links} 条链接；缓存 ${(payload.fixture.indexBytes / 1024).toFixed(0)}KB；cargo ${payload.cargoSeconds}s；${payload.runtime?.os ?? "?"}/${payload.runtime?.arch ?? "?"}`,
  );

  const report = {
    generatedAt: new Date().toISOString(),
    notes: payload.fixture.notes,
    budgets: BUDGETS,
    runtime: payload.runtime,
    rss: payload.rss,
    metrics: payload.metrics,
    checks,
    deltas,
    // 基线差值只报告：CI runner 之间的绝对耗时差异很容易超过 20%，
    // 真正要守住的是预算本身（含 20% 容差）。
    pass: checks.every((item) => item.ok),
  };

  mkdirSync(dirname(resolve(args.json)), { recursive: true });
  writeFileSync(args.json, `${JSON.stringify(report, null, 2)}\n`);

  if (args.updateBaseline) {
    const path = args.baseline ?? ".perf/baseline.json";
    mkdirSync(dirname(resolve(path)), { recursive: true });
    writeFileSync(
      path,
      `${JSON.stringify({ measuredAt: report.generatedAt, metrics: payload.metrics }, null, 2)}\n`,
    );
    console.log(`基线已写入 ${path}`);
  }

  if (!report.pass && args.enforce) {
    console.error("性能预算未达标");
    process.exit(1);
  }
  if (!report.pass) console.warn("（未加 --enforce，本次只报告，不失败）");
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
