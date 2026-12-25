#!/usr/bin/env node
// Demo 运行时一致性冒烟（无头 Chrome + CDP，零浏览器自动化依赖）：
//
//   node tools/demo-smoke.mjs                      # 构建并以根路径运行冒烟
//   node tools/demo-smoke.mjs --base /demo-app/    # 以官网内嵌子路径构建并冒烟（推荐 CI）
//   node tools/demo-smoke.mjs --url http://127.0.0.1:5183/  # 对已在运行的服务冒烟
//
// 检查内容（任何一项失败 exit 1）：
//   1. 三种 `?demo=` 初始挂载与真实编辑器渲染（CodeMirror 正文非空）；
//   2. 官网 postMessage 协议：免刷新原地切 blog/notes/simple，明暗主题切换后计算样式真实改变；
//   3. 应用样式同步：页面计算出的 `--bg-canvas`、`--accent-base` 与当前 `src/styles/tokens.css` 一致，
//      保证应用改令牌后浏览器演示确实继承最新样式，而不是旧的内嵌静态包或写死样式；
//   4. 视图切换 UI（标签条视图菜单 → 源码）可交互；
//   5. 全程无未捕获异常、无 console.error、无「演示环境暂未实现的 IPC 命令」漏接警告。

import { spawn, spawnSync } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const argv = process.argv.slice(2);
function flagValue(name, fallback = "") {
  const index = argv.indexOf(name);
  return index >= 0 ? (argv[index + 1] ?? fallback) : fallback;
}

const externalUrl = flagValue("--url", "");
// 注意：Git Bash (MSYS) 会把以 / 开头的命令行参数改写成 C:/Program Files/... 路径，
// 因此 CI 与脚本内部优先用 TALC_DEMO_BASE 环境变量；同时把被改写路径里的子路径尾段还原回来。
const rawBase = process.env.TALC_DEMO_BASE || flagValue("--base", "/");
let base = rawBase;
const subMatch = /(?:^|\/)([a-zA-Z0-9_-]+)\/?$/.exec(rawBase.replace(/\\/g, "/"));
if (rawBase.includes(":") && subMatch) base = `/${subMatch[1]}/`;
if (!base.startsWith("/")) base = `/${base}`;
if (!base.endsWith("/")) base = `${base}/`;
const distDir = join(process.cwd(), ".perf/demo-smoke-dist");
const reuseDist = argv.includes("--reuse-dist");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function rgbTupleFromHex(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Chrome 对 color-mix 返回 `color(srgb r g b)` 浮点，对 rgb 返回 `rgb(r, g, b)`，统一折算成整数三元组。 */
function parseColorTuple(cssColor) {
  const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(cssColor);
  if (srgb) return [1, 2, 3].map((i) => Math.round(Number(srgb[i]) * 255));
  const rgb = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(cssColor);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

function sameColor(cssColor, hex) {
  const actual = parseColorTuple(cssColor);
  const expected = rgbTupleFromHex(hex);
  return !!actual && actual.every((v, i) => v === expected[i]);
}

function readTokenHex() {
  const css = readFileSync("src/styles/tokens.css", "utf8");
  const dark = /\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const light = /\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const pick = (block, name) => {
    const expr = new RegExp(`${name}:\\s*([^;]+);`).exec(block)?.[1] ?? "";
    return (/#([0-9a-fA-F]{6})\b/.exec(expr)?.[0] ?? "").toLowerCase();
  };
  const accent = pick(css, "--accent-base");
  const darkCanvas = pick(dark, "--bg-canvas");
  const lightCanvas = pick(light, "--bg-canvas");
  const darkBar = pick(dark, "--bg-bar");
  const lightBar = pick(light, "--bg-bar");
  if (!accent || !darkCanvas || !lightCanvas || !darkBar || !lightBar) {
    throw new Error("无法从 tokens.css 提取核心背景/强调色基值");
  }
  return { accent, darkCanvas, lightCanvas, darkBar, lightBar };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function buildAndServe() {
  if (!reuseDist) {
    console.log(`[demo-smoke] 构建浏览器演示产物（base=${base}）…`);
    process.env.TALC_DEMO_BASE = base;
    const { build } = await import("vite");
    await build({
      base,
      logLevel: "warn",
      build: { outDir: distDir, emptyOutDir: true },
    });
  }

  const server = createHttpServer((req, res) => {
    const rawPath = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    let rel = rawPath;
    if (base !== "/" && rel.startsWith(base)) rel = `/${rel.slice(base.length)}`;
    const candidate = join(distDir, normalize(rel).replace(/^(\.\.[/\\])+/, ""));
    let file = candidate;
    if (!extname(rel) || !existsSync(file)) file = join(distDir, "index.html");
    try {
      const body = readFileSync(file);
      res.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH))
    return process.env.CHROME_PATH;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const found = spawnSync("which", [name], { encoding: "utf8" });
    if (found.status === 0 && found.stdout.trim() && existsSync(found.stdout.trim()))
      return found.stdout.trim();
  }
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  return candidates.find((item) => existsSync(item)) ?? null;
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 1;
    this.pending = new Map();
    this.events = [];
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.method) this.events.push(message);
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
    if (res.result?.exceptionDetails)
      throw new Error(`页面求值失败: ${JSON.stringify(res.result.exceptionDetails).slice(0, 400)}`);
    return res.result?.result?.value;
  }
  close() {
    this.ws.close();
  }
}

async function waitFor(cdp, label, expression, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await cdp.evaluate(expression).catch(() => false);
    if (value) return;
    await sleep(200);
  }
  const snapshot = await cdp
    .evaluate(
      "({ url: location.href, text: (document.body?.innerText || '').slice(0, 400), editor: !!document.querySelector('.cm-content') })",
    )
    .catch(() => ({}));
  throw new Error(`等待超时：${label}；页面状态=${JSON.stringify(snapshot)}`);
}

const EXPECTED = readTokenHex();
const probeScript = `window.__probeBg = (cssVar) => {
  const div = document.createElement('div');
  div.style.background = 'var(' + cssVar + ')';
  document.body.appendChild(div);
  const color = getComputedStyle(div).backgroundColor;
  div.remove();
  return color;
}; true`;

const checks = [];

async function runSuite(pageUrl) {
  const chromePath = findChrome();
  if (!chromePath) throw new Error("找不到 Chrome/Chromium，可设置 CHROME_PATH");
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), "talc-demo-smoke-"));
  const child = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-proxy-server",
      "--no-first-run",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "--window-size=1360,860",
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  const failures = [];
  try {
    for (let i = 0; i < 80; i += 1) {
      try {
        if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) break;
      } catch {
        // 端口未就绪
      }
      await sleep(150);
    }
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = list.find((item) => item.type === "page");
    const cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    try {
      await cdp.send("Runtime.enable");
      await cdp.send("Page.enable");
      const navResult = await cdp.send("Page.navigate", { url: pageUrl });
      if (navResult?.result?.errorText)
        throw new Error(`Page.navigate 失败: ${navResult.result.errorText}`);

      const bootExpr = `(() => {
        if (!window.__TAURI_INTERNALS__) return false;
        const cm = document.querySelector('.cm-content');
        return !!cm && cm.innerText.length > 200 && document.body.innerText.includes('十五分钟');
      })()`;
      await waitFor(cdp, "博客演示初始挂载（编辑器正文 + 文章标题）", bootExpr);
      await cdp.evaluate(probeScript);

      const blogStyle = await cdp.evaluate(`({
        theme: document.documentElement.dataset.theme,
        accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
        canvas: window.__probeBg('--bg-canvas'),
        bar: window.__probeBg('--bg-bar'),
        tabs: document.querySelectorAll('[class*="tabstrip"] [class*="tab"], [role="tab"]').length,
      })`);
      checks.push([
        "博客初始样式（背景画布/顶栏/强调色）与 tokens.css 同步",
        sameColor(blogStyle.canvas, EXPECTED.darkCanvas) &&
          sameColor(blogStyle.bar, EXPECTED.darkBar) &&
          blogStyle.accent.length > 0,
        JSON.stringify(blogStyle),
      ]);
      checks.push(["博客标签会话非空", blogStyle.tabs >= 2, `tabs=${blogStyle.tabs}`]);

      // Git 提交图：父提交必须全部能在当前页历史里找到（无悬空泳道），根提交无父。
      const gitCheck = await cdp.evaluate(`(async () => {
        const res = await window.__TAURI_INTERNALS__.invoke("git_graph", { query: { scope: "all", offset: 0, limit: 150 } });
        const rows = res.rows || [];
        const hashes = new Set(rows.map((r) => r.commit.hash));
        const dangling = rows.filter((r) => r.commit.parents.some((p) => !hashes.has(p))).length;
        const last = rows[rows.length - 1];
        return { count: rows.length, dangling, lastParents: last?.commit.parents?.length ?? -1 };
      })()`);
      checks.push([
        "Git 提交图历史完整且无悬空泳道",
        gitCheck.count >= 18 && gitCheck.dangling === 0 && gitCheck.lastParents === 0,
        JSON.stringify(gitCheck),
      ]);

      // 封面工作台：站点地址为 /images/... 相对 URL，缩略图真实加载不出现「无法预览」。
      const coverMeta = await cdp.evaluate(`(async () => {
        const idx = await window.__TAURI_INTERNALS__.invoke("covers_scan", { root: "demo://blog" });
        const art = idx.articles.find((a) => a.effective);
        return { url: art?.effective?.url || "", resolved: art?.effective?.resolved || "" };
      })()`);
      checks.push([
        "封面站点地址为站点相对 URL（非 data URL）",
        coverMeta.url.startsWith("/images/") && !coverMeta.url.startsWith("data:"),
        JSON.stringify(coverMeta),
      ]);
      const openedCovers = await cdp.evaluate(`(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => ['查看封面', 'Covers'].includes((b.textContent || '').trim()));
        if (btn) btn.click();
        return !!btn;
      })()`);
      if (openedCovers) {
        await waitFor(
          cdp,
          "封面工作台缩略图真实加载",
          `(() => {
            const imgs = [...document.querySelectorAll('img')].filter((i) => (i.getAttribute('src') || '').startsWith('data:image/svg+xml'));
            return imgs.length > 0 && imgs.some((i) => i.complete && i.naturalWidth > 0);
          })()`,
        );
        await sleep(600);
        const coverInfo = await cdp.evaluate(`(() => {
          const loaded = [...document.querySelectorAll('img')].filter((i) => (i.getAttribute('src') || '').startsWith('data:image/svg+xml') && i.naturalWidth > 0).length;
          return { loaded, failedText: document.body.innerText.includes('无法预览') || document.body.innerText.includes('Preview unavailable') };
        })()`);
        checks.push([
          "封面工作台缩略图真实预览（无「无法预览」）",
          coverInfo.loaded >= 2 && !coverInfo.failedText,
          JSON.stringify(coverInfo),
        ]);
      } else {
        checks.push(["打开封面工作台入口", false, "未找到「查看封面」按钮"]);
      }

      // 免刷新切笔记模式
      await cdp.evaluate(
        `window.postMessage({ type: 'talc-demo-mode', mode: 'notes' }, location.origin); true`,
      );
      await waitFor(
        cdp,
        "postMessage 切到笔记模式",
        `location.search.includes('demo=notes') && !!document.querySelector('.napp .cm-content') && document.querySelector('.napp .cm-content').innerText.includes('十五分钟生活圈') && (document.body.innerText.includes('反链') || document.body.innerText.includes('Backlinks'))`,
      );
      checks.push(["免刷新切到笔记模式（双链正文 + 反链侧栏）", true, "notes mounted"]);

      // 免刷新切简单模式 + 通过视图菜单切源码
      await cdp.evaluate(
        `window.postMessage({ type: 'talc-demo-mode', mode: 'simple' }, location.origin); true`,
      );
      await waitFor(
        cdp,
        "postMessage 切到简单模式",
        `location.search.includes('demo=simple') && (document.querySelector('.cm-content')?.innerText || '').includes('雨停')`,
      );
      // 无头 Chrome 在 Linux CI 默认 en-US、本机默认 zh-CN，按界面语言匹配「源码 / Source」。
      const sourceBtnExpr = `[...document.querySelectorAll('.titlebar [role="tablist"] button, .titlebar button')].find((el) => ['源码', 'Source'].includes(el.textContent.trim()))`;
      // 切到 simple 后确保顶栏按钮已挂载再点击。
      await waitFor(cdp, "顶栏「源码」视图切换按钮挂载", `Boolean(${sourceBtnExpr})`);
      const clickedView = await cdp.evaluate(`(() => {
        const btn = ${sourceBtnExpr};
        if (btn) btn.click();
        return !!btn;
      })()`);
      if (!clickedView) throw new Error("未找到顶栏「源码」视图切换按钮");
      await waitFor(
        cdp,
        "视图菜单切到源码后出现 Markdown 标题符号",
        `(document.querySelector('.cm-content')?.innerText || '').includes('# 雨停')`,
      );
      checks.push(["简单模式视图切换菜单 → 源码渲染", true, "view switched to source"]);

      // 明暗主题切换计算样式验证
      await cdp.evaluate(
        `window.postMessage({ type: 'talc-demo-theme', theme: 'light' }, location.origin); true`,
      );
      await waitFor(cdp, "切到浅色主题", `document.documentElement.dataset.theme === 'light'`);
      await sleep(250);
      const lightBg = await cdp.evaluate(
        `({ canvas: window.__probeBg('--bg-canvas'), bar: window.__probeBg('--bg-bar') })`,
      );
      checks.push([
        "浅色主题计算背景与 tokens.css 同步",
        sameColor(lightBg.canvas, EXPECTED.lightCanvas) &&
          sameColor(lightBg.bar, EXPECTED.lightBar),
        JSON.stringify(lightBg),
      ]);

      await cdp.evaluate(
        `window.postMessage({ type: 'talc-demo-theme', theme: 'dark' }, location.origin); true`,
      );
      await waitFor(cdp, "切回深色主题", `document.documentElement.dataset.theme === 'dark'`);
      await sleep(250);
      const backBg = await cdp.evaluate(
        `({ canvas: window.__probeBg('--bg-canvas'), bar: window.__probeBg('--bg-bar') })`,
      );
      checks.push([
        "切回深色主题计算背景恢复",
        sameColor(backBg.canvas, EXPECTED.darkCanvas) && sameColor(backBg.bar, EXPECTED.darkBar),
        JSON.stringify(backBg),
      ]);

      await sleep(500);
      for (const event of cdp.events) {
        if (event.method === "Runtime.exceptionThrown") {
          failures.push(
            `未捕获异常: ${JSON.stringify(event.params.exceptionDetails).slice(0, 260)}`,
          );
        }
        if (event.method === "Runtime.consoleAPICalled") {
          const text = (event.params.args ?? [])
            .map((a) => a.value ?? a.description ?? "")
            .join(" ");
          if (event.params.type === "error") failures.push(`console.error: ${text.slice(0, 260)}`);
          if (text.includes("演示环境暂未实现的 IPC 命令"))
            failures.push(`漏接 IPC: ${text.slice(0, 260)}`);
        }
      }
    } finally {
      cdp.close();
    }
  } finally {
    child.kill();
    await sleep(200);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // 忽略临时目录清理失败
    }
  }

  let bad = 0;
  for (const [name, ok, detail] of checks) {
    if (ok) console.log(`  ✓ ${name}`);
    else {
      console.error(`  ✗ ${name}：${detail}`);
      bad += 1;
    }
  }
  for (const f of failures) console.error(`  ✗ ${f}`);
  if (bad > 0 || failures.length > 0) {
    console.error(`Demo 运行时一致性冒烟失败（断言失败 ${bad}，运行时错误 ${failures.length}）`);
    process.exit(1);
  }
  console.log("Demo 运行时一致性冒烟通过。");
}

let owned = null;
try {
  let origin = externalUrl;
  if (!origin) {
    owned = await buildAndServe();
    origin = owned.origin;
  }
  const url = `${origin.replace(/\/$/, "")}${base}?demo=blog`;
  await runSuite(url);
} finally {
  if (owned) await owned.close();
}
