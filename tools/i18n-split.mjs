#!/usr/bin/env node
// i18n 词典按「笔记首屏静态闭包用到的键」拆成 core / rest 两份运行时文件。
//
//   node tools/i18n-split.mjs            # 重新生成 src/i18n/generated/*.json
//   node tools/i18n-split.mjs --check    # 校验生成物是否最新（pnpm check 里跑）
//
// 事实源仍然是 src/i18n/zh-CN.json / en-US.json（工具、类型与翻译流程都只认它们）。
// core 的判定不靠人工清单：从笔记外壳入口做一次静态 import 遍历，收集源码里出现的
// i18n 键字面量与动态键前缀，只把这些键放进启动时同步加载的 core 分片；
// 其余键进 rest 分片，浏览器启动后空闲加载，切语言时整份加载。
// 这样笔记首屏不必解析/执行博客、设置、站点等模式的全部文案。

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const ROOT = "src";
const I18N = "src/i18n";
const OUT = "src/i18n/generated";
const ENTRY = "src/notes/NotesApp.tsx";
const LOCALES = ["zh-CN", "en-US"];
// 运行时用模板拼出来的键前缀（errors.${code}、mode.${view} 等）：整族都进 core，
// 避免首屏/提示条在 rest 到货前取不到文案。
const ALWAYS_CORE_PREFIXES = ["errors", "mode"];

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** 收集一个 TS/TSX 文件里的静态相对 import（跳过 import type 与动态 import()）。 */
function staticImports(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  let pending = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (pending === null) {
      if (!trimmed.startsWith("import ")) continue;
      if (trimmed.startsWith("import type ")) continue;
      if (trimmed.startsWith("import(")) continue;
      // 单行 import "x" / import x from "x"
      const side = /^import\s+["']([^"']+)["']/.exec(trimmed);
      if (side) {
        out.push(side[1]);
        continue;
      }
      if (/\bfrom\s+["'][^"']+["']/.test(trimmed)) {
        const m = /from\s+["']([^"']+)["']/.exec(trimmed);
        if (m) out.push(m[1]);
        continue;
      }
      pending = trimmed;
      continue;
    }
    pending += ` ${trimmed}`;
    const m = /\bfrom\s+["']([^"']+)["']/.exec(pending);
    if (m) {
      out.push(m[1]);
      pending = null;
    }
  }
  return out.filter((spec) => spec.startsWith("."));
}

function resolveModule(fromFile, spec) {
  if (/\.(css|svg|png|jpg|jpeg|webp|gif|woff2?)$/i.test(spec)) return null;
  const base = resolve(dirname(fromFile), spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.json`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function walkStaticGraph(entry) {
  const seen = new Set();
  const queue = [resolve(entry)];
  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || seen.has(file)) continue;
    if (!file.endsWith(".ts") && !file.endsWith(".tsx")) continue;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    for (const spec of staticImports(text)) {
      const next = resolveModule(file, spec);
      if (next) queue.push(next);
    }
  }
  return [...seen];
}

function collectCoreKeys(keys) {
  const keySet = new Set(keys);
  const core = new Set();
  for (const key of keys) {
    if (ALWAYS_CORE_PREFIXES.some((prefix) => key.startsWith(`${prefix}.`))) core.add(key);
  }
  const files = walkStaticGraph(ENTRY);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    // 字符串字面量里直接写出的键（含数据表里存的键，之后交给 t() 使用）
    for (const match of text.matchAll(/["'`]([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)["'`]/g)) {
      if (keySet.has(match[1])) core.add(match[1]);
    }
    // 模板字面量前缀：t(`notes.toast.${kind}`) 这类
    for (const match of text.matchAll(/`([a-zA-Z0-9_.]+)\.\$\{/g)) {
      const prefix = `${match[1]}.`;
      for (const key of keys) if (key.startsWith(prefix)) core.add(key);
    }
  }
  return core;
}

function pick(source, keys) {
  const out = {};
  for (const key of keys) out[key] = source[key];
  return out;
}

function main() {
  const check = process.argv.includes("--check");
  const sources = Object.fromEntries(
    LOCALES.map((locale) => [locale, readJson(join(I18N, `${locale}.json`))]),
  );
  const keys = Object.keys(sources["zh-CN"]);
  for (const locale of LOCALES) {
    const other = Object.keys(sources[locale]);
    if (other.length !== keys.length || other.some((key) => !(key in sources["zh-CN"]))) {
      console.error(`词条键不一致：${locale}.json 与 zh-CN.json 必须拥有完全相同的键`);
      process.exit(1);
    }
  }

  const coreKeys = collectCoreKeys(keys);
  const core = keys.filter((key) => coreKeys.has(key));
  const rest = keys.filter((key) => !coreKeys.has(key));

  const outputs = new Map();
  for (const locale of LOCALES) {
    const source = sources[locale];
    outputs.set(
      join(OUT, `${locale}.core.json`),
      `${JSON.stringify(pick(source, core), null, 2)}\n`,
    );
    outputs.set(
      join(OUT, `${locale}.rest.json`),
      `${JSON.stringify(pick(source, rest), null, 2)}\n`,
    );
  }

  if (check) {
    const stale = [];
    for (const [path, content] of outputs) {
      if (!existsSync(path) || readFileSync(path, "utf8") !== content) stale.push(path);
    }
    if (stale.length > 0) {
      console.error(`i18n 分片不是最新：${stale.map((p) => relative(".", p)).join("、")}`);
      console.error("请运行 `pnpm i18n:split` 重新生成");
      process.exit(1);
    }
    console.log(`i18n 分片校验通过：core ${core.length} 键 / rest ${rest.length} 键`);
    return;
  }

  mkdirSync(OUT, { recursive: true });
  for (const [path, content] of outputs) writeFileSync(path, content);
  console.log(`已生成 ${OUT}：core ${core.length} 键 / rest ${rest.length} 键`);
}

main();
