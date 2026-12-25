#!/usr/bin/env node
// 收集 Windows 发布产物到 release-assets/ 并生成 SHA256SUMS.txt（供 release.yml 上传）。
//
// 收集两类安装器，命名互不冲突：
//   - Talc_<version>_x64-setup.exe       HTML 向导安装器（tools/build-installer.mjs 产出，主推）
//   - Talc_<version>_x64-nsis-setup.exe  Tauri 原生 NSIS 安装器（pnpm tauri build --bundles nsis 产出）

import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const releaseDir = join(root, "target", "release");
const nsisDir = join(releaseDir, "bundle", "nsis");
const customDir = join(releaseDir, "bundle", "installer");
const version = JSON.parse(
  readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8"),
).version;

const outDir = join(root, "release-assets");
mkdirSync(outDir, { recursive: true });

/** @type {string[]} */
const staged = [];

function stageCopy(from, name) {
  if (!existsSync(from)) {
    throw new Error(`发布产物不存在：${from}`);
  }
  const to = join(outDir, name);
  copyFileSync(from, to);
  staged.push(name);
  console.log(`已收集产物：${name}`);
}

const htmlSetup = join(customDir, `Talc_${version}_x64-setup.exe`);
if (existsSync(htmlSetup)) {
  stageCopy(htmlSetup, `Talc_${version}_x64-setup.exe`);
} else {
  console.warn(`未找到 HTML 向导安装器：${htmlSetup}`);
}

if (existsSync(nsisDir)) {
  const nsisSetups = readdirSync(nsisDir)
    .filter(
      (name) => name.toLowerCase().endsWith("-setup.exe") && !name.endsWith("-setup-signed.exe"),
    )
    .sort();
  if (nsisSetups.length > 0) {
    stageCopy(join(nsisDir, nsisSetups[0]), `Talc_${version}_x64-nsis-setup.exe`);
  }
}

if (staged.length === 0) {
  throw new Error("没有收集到任何 Windows 安装包产物（NSIS / HTML 安装器均缺失）。");
}

const sums = staged
  .map((name) => {
    const hash = createHash("sha256")
      .update(readFileSync(join(outDir, name)))
      .digest("hex");
    return `${hash}  ${name}`;
  })
  .join("\n");
writeFileSync(join(outDir, "SHA256SUMS.txt"), `${sums}\n`, "utf8");
console.log(`SHA256SUMS.txt 已生成，共 ${staged.length} 个安装包。`);
