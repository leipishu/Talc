#!/usr/bin/env node
// Rust 行数棘轮。
//
//   node tools/line-budget.mjs            # 检查
//   node tools/line-budget.mjs --update   # 把当前状态写成新的白名单（只允许变小）
//
// 规则：
//   1. 不在白名单里的 `.rs` 超过 400 行 → 失败；
//   2. 在白名单里的文件，行数超过登记值 → 失败（棘轮只往下走）；
//   3. 已经降到上限以内的条目会被提示删掉，下一次 `--update` 自动清理。
//
// 白名单是"历史欠账"清单，不是"允许无限长"的许可证：拆完之后要把它删掉。
// 不引依赖、不解析 Rust，只数行，所以能在 CI 的轻量 job 里跑，成本 < 1s。

import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = "src-tauri";
const LIMIT = 400;
const BUDGET = "tools/line-budget.json";

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "target" || name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    const info = statSync(path);
    if (info.isDirectory()) walk(path, out);
    else if (name.endsWith(".rs")) out.push({ path, lines: countLines(path) });
  }
  return out;
}

function countLines(path) {
  const text = readFileSync(path, "utf8");
  if (text === "") return 0;
  // 末尾换行不算多一行；Windows 的 CRLF 也一样
  const trimmed = text.endsWith("\n") ? text.slice(0, -1) : text;
  return trimmed.split("\n").length;
}

function key(path) {
  return relative(ROOT, path).split(sep).join("/");
}

if (!existsSync(ROOT)) {
  console.error(`找不到 ${ROOT}：在仓库根目录运行`);
  process.exit(1);
}

const files = walk(ROOT).sort((a, b) => b.lines - a.lines);
const allow = existsSync(BUDGET) ? (JSON.parse(readFileSync(BUDGET, "utf8")).allow ?? {}) : {};
const update = process.argv.includes("--update");

const offenders = [];
const grown = [];
const stale = [];

for (const file of files) {
  const name = key(file.path);
  const budget = allow[name];
  if (budget === undefined) {
    if (file.lines > LIMIT) offenders.push(file);
    continue;
  }
  if (file.lines > budget) grown.push({ ...file, budget });
  else if (file.lines <= LIMIT) stale.push({ ...file, budget });
}

const label = (file) => `${key(file.path).padEnd(46)} ${String(file.lines).padStart(5)} 行`;

if (offenders.length > 0) {
  console.error(`以下文件超过 ${LIMIT} 行，且不在白名单里：\n`);
  for (const file of offenders) console.error(`  ${label(file)}  (超 ${file.lines - LIMIT})`);
  console.error("\n按职责拆开（纯移动 + mod 重导出），或先在 PR 里说明为什么不能拆。");
}

if (grown.length > 0) {
  console.error(`\n以下文件比登记的更长（棘轮只允许变小）：\n`);
  for (const file of grown) {
    console.error(`  ${label(file)}  登记 ${file.budget} 行（+${file.lines - file.budget}）`);
  }
  console.error("\n要么把新增逻辑放进新文件，要么在同一个 PR 里把它拆小。");
}

if (update) {
  const next = {};
  for (const file of files) {
    const name = key(file.path);
    if (file.lines <= LIMIT) continue;
    // 只收紧不放松：已登记的条目取当前值与旧登记的较小者
    next[name] = Math.min(file.lines, allow[name] ?? file.lines);
  }
  writeFileSync(BUDGET, `${JSON.stringify({ limit: LIMIT, allow: next }, null, 2)}\n`);
  console.log(`白名单已更新：${BUDGET}（${Object.keys(next).length} 条欠账）`);
}

if (stale.length > 0 && !update) {
  console.log(`\n已经达标、可以从白名单删掉的条目：${stale.length} 个（跑 --update 自动清理）`);
}

if (!update) {
  const worst = files.slice(0, 3);
  console.log(
    `共 ${files.length} 个 Rust 文件，最长 ${worst.map((f) => `${key(f.path)} ${f.lines}`).join("、")}`,
  );
}

if ((offenders.length > 0 || grown.length > 0) && !update) process.exit(1);
