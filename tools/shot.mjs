// 截图工具：打开页面、可选地点击某个选择器、截图存盘。用于改完 UI 后的目视核对。
//   node tools/shot.mjs --url "http://localhost:5183/?demo=1&route=notes" --out .perf/a.png
//   node tools/shot.mjs --url ... --click "[aria-label='设置']" --out .perf/b.png
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
};

const url = arg("url");
const out = arg("out", ".perf/shot.png");
const click = arg("click");
const hover = arg("hover");
const evaluate = arg("eval");
const width = Number(arg("width", "1280"));
const height = Number(arg("height", "820"));
const scale = Number(arg("scale", "1"));

const CHROME = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].find((path) => path && existsSync(path));

if (!CHROME) throw new Error("找不到 Chrome");

const profile = mkdtempSync(join(tmpdir(), "talc-shot-"));
const port = 9411;
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    `--force-device-scale-factor=${scale}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function targets() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await response.json();
      const page = list.find((item) => item.type === "page");
      if (page) return page;
    } catch {
      // 浏览器还没起来
    }
    await sleep(150);
  }
  throw new Error("连不上 Chrome");
}

const page = await targets();
const socket = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();

socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  const waiter = pending.get(message.id);
  if (waiter) {
    pending.delete(message.id);
    waiter(message.result);
  }
});

await new Promise((resolve) => socket.addEventListener("open", resolve));

function send(method, params = {}) {
  const id = nextId;
  nextId += 1;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width,
  height,
  deviceScaleFactor: scale,
  mobile: false,
});
await send("Page.navigate", { url });
await sleep(2600);

if (evaluate) {
  await send("Runtime.evaluate", { expression: evaluate, returnByValue: true });
  await sleep(700);
}

if (hover) {
  await send("Runtime.evaluate", {
    expression: `(() => {
      const el = document.querySelector(${JSON.stringify(hover)});
      if (!el) return "missing";
      const r = el.getBoundingClientRect();
      for (const type of ["mousemove", "mouseover"]) {
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
      }
      return "ok";
    })()`,
    returnByValue: true,
  });
  await sleep(1200);
}

if (click) {
  const result = await send("Runtime.evaluate", {
    expression: `(() => {
      const el = document.querySelector(${JSON.stringify(click)});
      if (!el) return "missing";
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      el.click();
      return "ok";
    })()`,
    returnByValue: true,
  });
  if (result?.result?.value !== "ok") console.error(`点击失败：${click}`);
  await sleep(900);
}

const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(out, Buffer.from(shot.data, "base64"));
console.log(`已保存 ${out}`);

socket.close();
chrome.kill();
await sleep(200);
rmSync(profile, { recursive: true, force: true });
process.exit(0);
