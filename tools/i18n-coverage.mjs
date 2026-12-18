#!/usr/bin/env node
// 翻译键覆盖率报告。
//
//   pnpm check:i18n
//
// 两份字典的键集合必须完全一致（编译期的 Record<MessageKey, string> 已经拦了一层，
// 这里给 CI 一个独立、可读的报告）。另外扫源码里 `t("...")` / `hasMessage("...")`
// 的字面量键：动态键经 `as MessageKey` 传进来时编译期看不见，这里兜底一次。
//
// 未被引用的键只报告不失败：命令表、向导和动态数据会按 key 取文案，
// 纯字符串扫描认不全它们，拿这个数字当门禁只会逼出假清理。

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LOCALES = ["zh-CN", "en-US"];
const SOURCE_DIRS = ["src"];
const dictionaries = Object.fromEntries(
  LOCALES.map((locale) => [locale, JSON.parse(readFileSync(`src/i18n/${locale}.json`, "utf8"))]),
);

const zhKeys = Object.keys(dictionaries["zh-CN"]);
const keySet = new Set(zhKeys);
const sourceFiles = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.tsx?$/.test(entry.name)) sourceFiles.push(path);
  }
}
for (const dir of SOURCE_DIRS) walk(dir);

const used = new Set();
const called = new Set();
const STRING = /(["'`])([^"'`\n]+)\1/g;
const CALL = /\b(?:t|hasMessage)\(\s*(["'])([^"']+)\1/g;

for (const file of sourceFiles) {
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(STRING)) {
    if (keySet.has(match[2])) used.add(match[2]);
  }
  for (const match of text.matchAll(CALL)) called.add(match[2]);
}

const parity = LOCALES.flatMap((locale) =>
  Object.keys(dictionaries[locale])
    .filter((key) => !keySet.has(key))
    .map((key) => `${locale}:${key}`),
);
const missing = [...called].filter((key) => !keySet.has(key)).sort();
const unused = zhKeys.filter((key) => !used.has(key));

console.log(`翻译键：${zhKeys.length} 个，源码直接引用 ${used.size} 个`);
console.log(`覆盖率：${((used.size / zhKeys.length) * 100).toFixed(1)}%`);
if (unused.length > 0) {
  console.log(
    `未直接引用 ${unused.length} 个（多为动态键，示例：${unused.slice(0, 10).join(", ")}）`,
  );
}

let failed = false;
if (parity.length > 0) {
  console.error(`字典键不一致：${parity.slice(0, 20).join(", ")}`);
  failed = true;
}
if (missing.length > 0) {
  console.error(`t()/hasMessage() 字面量键缺失：${missing.join(", ")}`);
  failed = true;
}
if (failed) process.exit(1);
