#!/usr/bin/env node
// 冷启动基准：无头 Chrome 打开应用，读首屏时间与资源开销。
//
//   pnpm dev                                   # 开发模式基线
//   node tools/boot-bench.mjs --url http://localhost:5183/
//   pnpm build && npx vite preview --port 5184  # 生产基线
//   node tools/boot-bench.mjs --url http://localhost:5184/ --enforce
//   node tools/boot-bench.mjs --url http://localhost:5184/ --enforce --enforce-timing
//
// 量的是「从页面导航开始到窗口该露面的时刻」：
//   reveal  —— `app:revealed` 埋点，首屏块到货且画进 DOM 之后
//   boot    —— `app:boot`，入口模块开始求值（之前是下载 + 解析）
//   resources/transfer —— 首屏之前（`app:revealed` 之前开始）的请求数与字节数
//
// 只依赖本机 Chrome 与 Node 22 的 WebSocket，不装浏览器。
//
// `--enforce` 只卡请求数与字节数（确定性）；`--enforce-timing` 才连耗时一起卡——
// 共享 runner 与冷字体缓存会让耗时抖 2 倍，把时间写进门禁只会得到随机红灯。

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RUNS = 3;
const BUDGET_FILE = "tools/boot-baseline.json";

const args = process.argv.slice(2);
const urlFlag = args.indexOf("--url");
const URL_ARG = urlFlag >= 0 ? args[urlFlag + 1] : "http://localhost:5183/";
const enforce = args.includes("--enforce");
const timing = args.includes("--enforce-timing");

/** 确定的指标：只受构建产物影响，CI 上可以硬判。 */
const HARD_METRICS = ["resources", "transferKb"];
const PAGE = `${URL_ARG}${URL_ARG.includes("?") ? "&" : "?"}profile=1`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH))
    return process.env.CHROME_PATH;
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  return candidates.find((item) => existsSync(item)) ?? null;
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
    if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails));
    return res.result?.result?.value;
  }
  close() {
    this.ws.close();
  }
}

const PROBE = `(() => {
  const marks = Object.fromEntries(performance.getEntriesByType('mark').map((e) => [e.name, e.startTime]));
  const paint = Object.fromEntries(performance.getEntriesByType('paint').map((e) => [e.name, e.startTime]));
  // 只算「首屏之前」开始的请求：预取是刻意推到露面之后的，把它算进来量到的就不是
  // 首屏成本了，而是「首屏 + 预热」——那条线只会随着功能增加一路涨。
  const revealed = marks['app:revealed'] ?? Infinity;
  const resources = performance.getEntriesByType('resource').filter((e) => e.startTime <= revealed);
  return {
    reveal: marks['app:revealed'] ?? null,
    boot: marks['app:boot'] ?? null,
    fcp: paint['first-contentful-paint'] ?? null,
    resources: resources.length,
    transfer: resources.reduce((sum, item) => sum + (item.encodedBodySize || 0), 0),
  };
})()`;

const chrome = findChrome();
if (!chrome) {
  console.error("找不到 Chrome/Edge：设置 CHROME_PATH 指向浏览器可执行文件");
  process.exit(1);
}

async function reachable(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

if (!(await reachable(URL_ARG))) {
  console.error(`等不到 ${URL_ARG}：先把 dev server 或 vite preview 跑起来`);
  process.exit(1);
}

const samples = [];

/** 每轮换一个临时端口。固定端口会撞上上一轮被 kill 但还没退干净的 Chrome——
 *  表现就是 `ECONNREFUSED ::1:9451`，看起来像"基准挂了"，其实是自己踩了自己。 */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

/** 起一个无头 Chrome，打开页面，读探针。失败抛错，由外层重试。 */
async function sample() {
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), "talc-boot-"));
  const child = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      // 共享 runner 的 /dev/shm 只有 64MB，Chrome 会随机崩在渲染进程上
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--no-first-run",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "--window-size=1280,820",
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i += 1) {
      up = await reachable(`http://localhost:${port}/json/version`);
      if (!up) await sleep(200);
    }
    if (!up) throw new Error("Chrome 没起来：CDP 端口无响应");

    const list = await (await fetch(`http://localhost:${port}/json/list`)).json();
    const page = list.find((item) => item.type === "page");
    if (!page) throw new Error("Chrome 没有可调试的页面");

    const cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    try {
      await cdp.send("Page.enable");
      await cdp.send("Runtime.enable");
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      await cdp.send("Page.navigate", { url: PAGE });

      for (let i = 0; i < 100; i += 1) {
        await sleep(100);
        const done = await cdp.evaluate(
          "document.readyState === 'complete' && !!window.talcPerf && window.talcPerf.snapshot().measures.some((m) => m.name === 'app:revealed')",
        );
        if (done) break;
      }
      return await cdp.evaluate(PROBE);
    } finally {
      cdp.close();
    }
  } finally {
    child.kill();
    await sleep(250);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // 临时目录删不掉不影响结论
    }
  }
}

// 第一轮只当热身：操作系统文件缓存、字体缓存、DNS/端口都还没热，冷跑能比稳态
// 慢一倍。把它算进中位数只会让门禁在 CI 上随机失败。
for (let run = -1; run < RUNS; run += 1) {
  let value = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      value = await sample();
      break;
    } catch (error) {
      // 无头浏览器偶发启动失败不该把整条 CI 判红：重试一次，两次都挂才算真挂
      if (attempt === 2) throw error;
      console.warn(`采样失败，重试一次：${error.message}`);
    }
  }
  if (run >= 0) samples.push(value);
}

function median(values) {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  return sorted[Math.floor(sorted.length / 2)];
}

const metrics = {
  reveal: median(samples.map((sample) => sample.reveal)),
  boot: median(samples.map((sample) => sample.boot)),
  fcp: median(samples.map((sample) => sample.fcp)),
  resources: median(samples.map((sample) => sample.resources)),
  transferKb: Math.round(median(samples.map((sample) => sample.transfer)) / 1024),
};

const round = (value) => (typeof value === "number" ? Math.round(value * 10) / 10 : null);
console.log(`URL ${PAGE}（${RUNS} 次中位数）`);
for (const [key, value] of Object.entries(metrics))
  console.log(`  ${key.padEnd(12)} ${round(value)}`);

const baseline = existsSync(BUDGET_FILE) ? JSON.parse(readFileSync(BUDGET_FILE, "utf8")) : null;
if (baseline) {
  const limits = baseline[URL_ARG.includes("5183") ? "dev" : "prod"] ?? {};
  const failed = Object.entries(limits).filter(([key, limit]) => metrics[key] > limit * 1.1);
  for (const [key, limit] of Object.entries(limits)) {
    console.log(`  ${key} 预算 ${limit}（上限 ${round(limit * 1.1)}）：${round(metrics[key])}`);
  }
  if (failed.length > 0) {
    // 请求数与字节数是确定的，CI 上可以硬判；耗时受共享 runner 与字体缓存影响，
    // 默认只警告，要卡时间得显式加 --enforce-timing。
    const hard = failed.filter(([key]) => HARD_METRICS.includes(key));
    const soft = failed.filter(([key]) => !HARD_METRICS.includes(key));
    if (soft.length > 0) {
      console.warn(
        `  耗时超出预算：${soft.map(([key]) => key).join("、")}（本地用 --enforce-timing 卡）`,
      );
    }
    if (enforce && hard.length > 0) {
      console.error(`体积超出预算：${hard.map(([key]) => key).join("、")}`);
      process.exit(1);
    }
    if (timing && soft.length > 0) {
      console.error("启动耗时超出预算 10%");
      process.exit(1);
    }
  }
}
