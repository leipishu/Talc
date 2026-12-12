#!/usr/bin/env node
// 笔记模式首屏的体积门禁。
//
//   pnpm build && pnpm bench:bundle
//
// 量两件事：
//   1. `NotesApp-*.js` 本身（RFC-0007 §5.9 的 60KB 预算，不含编辑器实现）；
//   2. 它通过 **静态 import** 能到达的全部 chunk 之和——这才是真正进入笔记模式
//      要下载的代码。编辑器、预览、markdown 目前都在这个闭包里。
//
// 第 2 项用"棘轮"而不是固定预算：现状远高于 60KB 目标，先用基线锁住不增长，
// 拆分编辑器/预览后再把基线往下调。基线在 tools/bundle-baseline.json。
//
// 涨了先看是谁进来，别直接改基线：笔记首屏**不得**静态到达 `editor/**`（CodeMirror
// 约 96KB gzip）。键盘快捷键这类"编辑器已经挂载才会走"的路径用动态 `import()`，
// 见 `src/notes/keys.ts` 的 `handleInline`。确认是新增功能带来的合理增长，再
// `node tools/bundle-budget.mjs --update-baseline` 并说明理由。

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const DIST = "dist/assets";
const BASELINE = "tools/bundle-baseline.json";
const ENTRY_BUDGET_KB = 60;
const GROWTH_LIMIT = 1.05;

function gzipKb(name) {
  return gzipSync(readFileSync(join(DIST, name))).length / 1024;
}

/** 静态 import 的 chunk 名。Rollup 输出形如 from"./chunk-abc.js"；动态 import 不算。 */
function staticImports(name) {
  const source = readFileSync(join(DIST, name), "utf8");
  const found = [];
  for (const match of source.matchAll(/from"\.\/([^"]+\.js)"/g)) {
    if (!match[1].includes(":")) found.push(match[1]);
  }
  return found;
}

function closure(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length > 0) {
    const name = queue.pop();
    if (!name || seen.has(name)) continue;
    if (!existsSync(join(DIST, name))) continue;
    seen.add(name);
    for (const next of staticImports(name)) queue.push(next);
  }
  return seen;
}

if (!existsSync(DIST)) {
  console.error(`找不到 ${DIST}：先跑 pnpm build`);
  process.exit(1);
}

const entries = readdirSync(DIST).filter((name) => /^NotesApp-.*\.js$/.test(name));
if (entries.length !== 1) {
  console.error(`期望一个 NotesApp chunk，实际 ${entries.length} 个：构建命名变了？`);
  process.exit(1);
}

const entry = entries[0];
const entryKb = gzipKb(entry);
const reach = closure(entry);
const closureKb = [...reach].reduce((sum, name) => sum + gzipKb(name), 0);

console.log(`${entry.padEnd(34)} ${entryKb.toFixed(1).padStart(7)}KB / ${ENTRY_BUDGET_KB}KB`);
console.log(
  `静态依赖闭包 ${String(reach.size).padStart(2)} 个块 ${closureKb.toFixed(1).padStart(7)}KB`,
);

const heaviest = [...reach]
  .filter((name) => name !== entry)
  .map((name) => ({ name, kb: gzipKb(name) }))
  .sort((a, b) => b.kb - a.kb)
  .slice(0, 5);
for (const item of heaviest) console.log(`  ${item.name.padEnd(32)} ${item.kb.toFixed(1)}KB`);

const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : null;
const update = process.argv.includes("--update-baseline");
const enforce = process.argv.includes("--enforce");

let failed = entryKb > ENTRY_BUDGET_KB;

if (baseline) {
  const limit = baseline.closureKb * GROWTH_LIMIT;
  const ok = closureKb <= limit;
  console.log(
    `对照基线 ${baseline.closureKb.toFixed(1)}KB：${closureKb.toFixed(1)}KB（上限 ${limit.toFixed(1)}KB）${ok ? "" : " 超过 5%"}`,
  );
  if (!ok) failed = true;
} else if (!update) {
  console.warn(`没有基线：${BASELINE} 缺失，闭包只报告不设门禁`);
}

if (update) {
  writeFileSync(
    BASELINE,
    `${JSON.stringify({ measuredAt: new Date().toISOString(), entryKb, closureKb }, null, 2)}\n`,
  );
  console.log(`基线已更新：${BASELINE}`);
}

if (failed && enforce) {
  console.error("笔记首屏体积未达标");
  process.exit(1);
}
if (failed) console.warn("（未加 --enforce，本次只报告，不失败）");
