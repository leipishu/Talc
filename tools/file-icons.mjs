#!/usr/bin/env node
// 从 `src-tauri/icons/file/*.svg` 生成 Windows 文件关联用的多尺寸 .ico。
//
//   pnpm gen:file-icons
//
// 为什么不用 `tauri icon`：那条命令吃的是方形应用图标，只会生成一套，
// 而这里要的是"文档形状"的两套（浅色 / 深色），尺寸也只到 256。
//
// 光栅化借本机 Chrome：SVG 由浏览器按目标尺寸重绘，比先渲大图再缩更干净；
// 每一档都从同一个矢量源重画，16 像素那档才不会糊成一团。ICO 容器按
// Vista 之后的 PNG 内嵌格式拼装，不引第三方依赖。

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SIZES = [16, 24, 32, 48, 64, 128, 256];

const VARIANTS = [
  { svg: "src-tauri/icons/file/md-file-light.svg", ico: "src-tauri/icons/md-file-light.ico" },
  { svg: "src-tauri/icons/file/md-file-dark.svg", ico: "src-tauri/icons/md-file-dark.ico" },
];

const CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

function browser() {
  const found = CANDIDATES.find((path) => existsSync(path));
  if (!found) throw new Error("找不到 Chrome / Edge：光栅化需要本机浏览器");
  return found;
}

/** 在页面里把同一份 SVG 按每一档尺寸重绘，取回 base64 PNG。 */
function rasterize(svgPath) {
  const svg = readFileSync(join(ROOT, svgPath), "utf8");
  const inline = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const page = `<!doctype html><meta charset="utf-8"><body><div id="out"></div><script>
const sizes = [${SIZES.join(",")}];
const img = new Image();
img.onload = () => {
  const parts = sizes.map((size) => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, size, size);
    return size + ":" + canvas.toDataURL("image/png").split(",")[1];
  });
  document.getElementById("out").setAttribute("data-png", parts.join("|"));
};
img.src = "${inline}";
</script></body>`;

  const dir = mkdtempSync(join(tmpdir(), "talc-icons-"));
  const file = join(dir, "render.html");
  writeFileSync(file, page, "utf8");

  const dom = execFileSync(
    browser(),
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--virtual-time-budget=5000",
      "--dump-dom",
      `file:///${file.replace(/\\/g, "/")}`,
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
  );

  const match = dom.match(/data-png="([^"]+)"/);
  if (!match) throw new Error(`${svgPath} 没有渲染出任何尺寸`);

  return match[1].split("|").map((part) => {
    const [size, data] = part.split(":");
    return { size: Number(size), png: Buffer.from(data, "base64") };
  });
}

/** ICO 容器：6 字节头 + 每档 16 字节目录 + 依次排布的 PNG 数据。 */
function packIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  let offset = 6 + frames.length * 16;
  const entries = frames.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...frames.map((frame) => frame.png)]);
}

for (const variant of VARIANTS) {
  const frames = rasterize(variant.svg);
  const target = join(ROOT, variant.ico);
  writeFileSync(target, packIco(frames));
  const total = frames.reduce((sum, frame) => sum + frame.png.length, 0);
  console.log(`${variant.ico}  ${frames.length} 档  ${(total / 1024).toFixed(1)} KB`);
}
