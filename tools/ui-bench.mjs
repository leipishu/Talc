#!/usr/bin/env node
// 前端性能冒烟：用无头 Chrome 打开 ?demo=1&profile=1，读 talcPerf 的埋点，
// 对照 RFC-0007 §5.9 的前端预算。
//
//   pnpm dev            # 另开一个终端
//   node tools/ui-bench.mjs
//   node tools/ui-bench.mjs --enforce --json .perf/ui.json
//
// 只依赖本机 Chrome 与 Node 的 WebSocket（Node 22+），不额外装浏览器。

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const APP = "http://localhost:5183";
const PAGE = `${APP}/?demo=1&route=notes&theme=dark&profile=1`;
const PORT = 9333;

/** RFC-0007 §5.9 的前端预算（毫秒）。 */
const BUDGETS = {
  startupMs: 800,
  notesMountMs: 100,
  openNoteMs: 120,
  tabSwitchMs: 30,
  keyToStateMs: 8,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH))
    return process.env.CHROME_PATH;
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  return candidates.find((item) => existsSync(item)) ?? null;
}

async function reachable(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitFor(url, tries = 80) {
  for (let i = 0; i < tries; i += 1) {
    if (await reachable(url)) return;
    await sleep(250);
  }
  throw new Error(`等不到 ${url}，先把 pnpm dev 跑起来`);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 1;
    this.pending = new Map();
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      const resolve = this.pending.get(message.id);
      if (resolve) {
        this.pending.delete(message.id);
        resolve(message);
      }
    };
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((ok, fail) => {
      ws.onopen = ok;
      ws.onerror = fail;
    });
    return new Cdp(ws);
  }

  send(method, params = {}) {
    const id = this.id++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve) => this.pending.set(id, resolve));
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.result?.exceptionDetails) {
      throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 400));
    }
    return res.result?.result?.value;
  }

  close() {
    this.ws.close();
  }
}

function percentile(values, ratio) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil(sorted.length * ratio) - 1;
  return sorted[Math.min(Math.max(index, 0), sorted.length - 1)];
}

function latest(snapshot, name) {
  const matches = snapshot.measures.filter((item) => item.name === name);
  return matches.length > 0 ? matches[matches.length - 1].ms : null;
}

async function main() {
  const args = process.argv.slice(2);
  const enforce = args.includes("--enforce");
  const relativeOnly = args.includes("--relative");
  const baselineFlag = args.indexOf("--baseline");
  const baselinePath = baselineFlag >= 0 ? args[baselineFlag + 1] : null;
  const jsonFlag = args.indexOf("--json");
  const out = jsonFlag >= 0 ? args[jsonFlag + 1] : ".perf/ui-latest.json";

  const chrome = findChrome();
  if (!chrome) {
    throw new Error("找不到 Chrome/Edge：设置 CHROME_PATH 指向浏览器可执行文件");
  }
  await waitFor(APP);

  const profile = mkdtempSync(join(tmpdir(), "talc-ui-bench-"));
  const child = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      "--window-size=1280,820",
      PAGE,
    ],
    { stdio: "ignore" },
  );

  try {
    await waitFor(`http://localhost:${PORT}/json/version`);
    const list = await (await fetch(`http://localhost:${PORT}/json/list`)).json();
    const page = list.find((item) => item.type === "page" && item.url.includes("5183"));
    if (!page) throw new Error("Chrome 里没有应用页面");
    const cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 820,
      deviceScaleFactor: 1,
      mobile: false,
    });

    for (let i = 0; i < 80; i += 1) {
      const ready = await cdp.evaluate(
        "!!document.querySelector('.nleaf') && document.querySelectorAll('.nrow').length > 0 && document.querySelectorAll('.ntab').length > 0",
      );
      if (ready) break;
      await sleep(250);
    }
    await sleep(400);

    const first = await cdp.evaluate("window.talcPerf && window.talcPerf.snapshot()");
    if (!first) throw new Error("埋点没有开启：确认 URL 带 profile=1，且是 dev 构建");

    // 打开第二篇（文件树里点“索引.md”），再切回第一枚标签
    await cdp.evaluate(`(() => {
      const row = [...document.querySelectorAll('.nrow')].find((item) => item.textContent.includes('索引.md'));
      row?.click();
    })()`);
    await sleep(600);
    // 在两枚标签之间来回切，采多次样本（首次切过去可能还在补读正文）
    for (let i = 0; i < 4; i += 1) {
      await cdp.evaluate(`document.querySelectorAll('.ntab')[${i % 2}]?.click()`);
      await sleep(220);
    }

    // 在正文里输入，采集 keydown → state update 的耗时
    await cdp.evaluate("document.querySelector('.cm-content')?.focus()");
    for (let i = 0; i < 12; i += 1) {
      const key = {
        key: "a",
        code: "KeyA",
        text: "a",
        unmodifiedText: "a",
        windowsVirtualKeyCode: 65,
        nativeVirtualKeyCode: 65,
      };
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...key });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
      await sleep(30);
    }
    await sleep(300);

    const last = await cdp.evaluate("window.talcPerf.snapshot()");
    const keys = last.measures.filter((item) => item.name === "notes:key").map((item) => item.ms);
    const tabs = last.measures.filter((item) => item.name === "notes:tab").map((item) => item.ms);

    const metrics = {
      startupMs: latest(last, "app:reveal"),
      notesMountMs: latest(last, "notes:mount"),
      openNoteMs: latest(last, "notes:open"),
      tabSwitchMs: percentile(tabs, 0.5),
      // 单次 p95 等于"N 次里最慢的一次"，CI 上被调度噪声放大；门禁看中位数，
      // p95 单独报告用来发现卡顿。
      keyToStateMs: percentile(keys, 0.5),
      keyP95Ms: percentile(keys, 0.95),
    };

    const checks = Object.entries(BUDGETS).map(([key, budget]) => {
      const value = metrics[key];
      return {
        key,
        value: typeof value === "number" ? Number(value.toFixed(2)) : null,
        budget,
        ok: typeof value === "number" && value <= budget,
      };
    });

    const baseline =
      baselinePath && existsSync(baselinePath)
        ? JSON.parse(readFileSync(baselinePath, "utf8"))
        : null;
    const deltas = baseline
      ? Object.keys(BUDGETS)
          .map((key) => {
            const before = baseline.metrics?.[key];
            const now = metrics[key];
            if (typeof before !== "number" || typeof now !== "number" || before <= 0) return null;
            const ratio = now / before;
            return { key, before, now, ratio, ok: ratio <= 1.2 };
          })
          .filter(Boolean)
      : [];

    console.log("指标                实测      预算      结果");
    for (const check of checks) {
      const value = check.value === null ? "—" : check.value.toFixed(1);
      console.log(
        `${check.key.padEnd(18)} ${value.padStart(8)}ms ${String(check.budget).padStart(6)}ms  ${check.ok ? "ok" : "超预算"}`,
      );
    }
    for (const delta of deltas) {
      console.log(
        `${delta.key} 相对基线 ${delta.before.toFixed(1)}ms → ${delta.now.toFixed(1)}ms（×${delta.ratio.toFixed(2)}）${delta.ok ? "" : " 超过 20%"}`,
      );
    }
    console.log(
      `样本：tab ${tabs.length} 次，按键 ${keys.length} 次（p95 ${metrics.keyP95Ms?.toFixed(1) ?? "—"}ms）；marks ${last.measures.length} 条`,
    );

    const report = {
      generatedAt: new Date().toISOString(),
      budgets: BUDGETS,
      metrics,
      checks,
      samples: { tabs: tabs.length, keys: keys.length },
      deltas,
      absolutePass: checks.every((item) => item.ok),
      relativePass: deltas.every((item) => item.ok),
      pass: relativeOnly
        ? deltas.every((item) => item.ok)
        : checks.every((item) => item.ok) && deltas.every((item) => item.ok),
      mode: relativeOnly ? "relative" : "absolute",
    };
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);

    cdp.close();
    if (!report.pass && (enforce || relativeOnly)) {
      console.error(relativeOnly ? "前端相对基线回归超过 20%" : "前端预算未达标");
      process.exitCode = 1;
    } else if (!report.pass) {
      console.warn("（未加 --enforce / --relative，本次只报告，不失败）");
    }
    if (relativeOnly && deltas.length === 0) {
      console.warn("没有基线：本次只建立报告，下一次开始比较");
    }
  } finally {
    child.kill();
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // Windows 上 Chrome 可能还持有文件句柄，下次启动会换新目录
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
