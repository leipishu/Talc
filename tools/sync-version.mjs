#!/usr/bin/env node
// 版本同步脚本：根目录 version.json 是全局唯一的版本事实源。
//
//   node tools/sync-version.mjs          # 把 version.json 写入所有清单、安装器占位与 Cargo.lock
//   node tools/sync-version.mjs --check  # 只校验是否已同步（CI 门禁），有漂移则退出 1
//
// 版本规则（version.json）：
//   version          基础版本号，如 "0.1.0"
//   isBetaAlpha      "A" = alpha、"B" = beta；"" / "R" / false / 省略 = 正式版（无后缀）
//   BetaAlphaVersion 跟在 beta / alpha 后的编号，如 1 → 0.1.0-alpha-1

import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SYNC_TARGETS, computeVersionInfo } from "./version-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const checkOnly = process.argv.includes("--check");
const raw = JSON.parse(readFileSync(join(root, "version.json"), "utf8"));
const info = computeVersionInfo(raw);

if (checkOnly) {
  const drifted = [];
  for (const target of SYNC_TARGETS) {
    const current = readFileSync(join(root, target.path), "utf8");
    const normalized = current.replace(/\r\n/g, "\n");
    if (target.transform(normalized, info.version) !== normalized) drifted.push(target.path);
  }
  if (drifted.length > 0) {
    console.error("版本清单与 version.json 不同步：");
    for (const file of drifted) console.error(`  - ${file}`);
    console.error("请运行 `pnpm version:sync` 后一起提交。");
    process.exit(1);
  }
  console.log(`版本检查通过：${info.version}（tag ${info.tag}）`);
} else {
  const changed = [];
  for (const target of SYNC_TARGETS) {
    const fullPath = join(root, target.path);
    const current = readFileSync(fullPath, "utf8");
    const normalized = current.replace(/\r\n/g, "\n");
    const next = target.transform(normalized, info.version);
    if (next !== current) {
      writeFileSync(fullPath, next, "utf8");
      changed.push(target.path);
    }
  }
  console.log(
    changed.length > 0
      ? `已同步版本 ${info.version}，更新文件：${changed.join(", ")}`
      : `版本清单已与 version.json 一致：${info.version}`,
  );
}

if (process.env.GITHUB_OUTPUT) {
  const outputs = [
    ["version", info.version],
    ["base_version", info.base],
    ["channel", info.channel ?? ""],
    ["channel_label", info.channelLabel ?? ""],
    ["tag", info.tag],
    ["prerelease", info.prereleaseArg],
  ];
  appendFileSync(process.env.GITHUB_OUTPUT, outputs.map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
}
