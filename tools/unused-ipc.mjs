#!/usr/bin/env node
/** 检查 `src/ipc/**` 里有没有「没有任何调用方」的命令封装。
 *
 *  为什么只盯 IPC：它是唯一允许 `invoke` 的地方，也是前端与 Rust 的契约。命令封装
 *  一旦失去调用方，就会让人误以为后端能力还活着（#25 就是一堆这样的残留）。
 *
 *  只统计真正包着 `invoke` 的函数，`requireDesktop` / `isDesktop` 这类辅助导出不参与。
 *  判断依据是文本引用而不是模块图：调用方都在 `src/` 里，Solid 的动态 import 也只走
 *  `src/app/chunks.ts` 的显式列表，文本命中足够，且不用为了这件事引依赖。
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path);
  }
  return out;
}

const ipcDir = join(root, "src", "ipc");
const ipcFiles = walk(ipcDir);
const sources = walk(join(root, "src")).filter((path) => !path.startsWith(ipcDir));

/** 把文件切成「每个导出的函数体」：命令封装的格式稳定，按声明分段足够了。 */
function wrappers(text) {
  const parts = text.split(/^export async function /m).slice(1);
  return parts
    .map((part) => {
      const name = part.match(/^(\w+)/)?.[1];
      const body = part.slice(0, part.indexOf("\n}\n") + 3);
      return name && body.includes("invoke(") ? { name, body } : null;
    })
    .filter(Boolean);
}

const violations = [];
for (const file of ipcFiles) {
  for (const { name } of wrappers(readFileSync(file, "utf8"))) {
    const used = sources.some((path) =>
      new RegExp(`\\b${name}\\b`).test(readFileSync(path, "utf8")),
    );
    if (!used) violations.push(`${relative(root, file).replace(/\\/g, "/")}: ${name}`);
  }
}

if (violations.length > 0) {
  console.error("没有调用方的 IPC 封装：");
  for (const line of violations) console.error(`  ${line}`);
  console.error("删掉封装与对应的 Rust 命令，或者补上调用方。");
  process.exit(1);
}

console.log("IPC 封装都有调用方。");
