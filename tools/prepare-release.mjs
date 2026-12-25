#!/usr/bin/env node
// CI Release 前置判定脚本（在 release.yml 的 Windows runner 上运行）：
//   1. 读取 version.json 计算完整版本号、tag 与是否为预发布；
//   2. push 事件仅当首行匹配 `chore(release): ...` 才继续（否则输出 should_run=false 跳过）；
//   3. 从提交信息提取 Release 标题和正文写入 release-notes.md，并输出到 GITHUB_OUTPUT。

import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeVersionInfo } from "./version-lib.mjs";
import { extractReleaseMetadata, isReleaseCommit } from "./release-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const eventName = process.env.EVENT_NAME || process.env.GITHUB_EVENT_NAME || "push";
const eventPath = process.env.GITHUB_EVENT_PATH || "";
const payload = eventPath ? JSON.parse(readFileSync(eventPath, "utf8")) : {};
const raw = JSON.parse(readFileSync(join(root, "version.json"), "utf8"));
const info = computeVersionInfo(raw);

const message =
  eventName === "push"
    ? String(payload.head_commit?.message ?? "")
    : String(process.env.INPUT_NOTES || "");

const shouldRun = eventName === "workflow_dispatch" || isReleaseCommit(message);
if (!shouldRun) {
  appendFileSync(process.env.GITHUB_OUTPUT, "should_run=false\n");
  console.log("提交首行不是 chore(release): 格式，跳过 Release 构建。");
  process.exit(0);
}

let { title, notes } = extractReleaseMetadata(message, info);
if (eventName === "workflow_dispatch" && process.env.INPUT_NOTES) {
  notes = process.env.INPUT_NOTES;
}

const notesPath = join(root, "release-notes.md");
writeFileSync(notesPath, `${notes}\n`, "utf8");

const outputs = {
  should_run: "true",
  version: info.version,
  base_version: info.base,
  channel: info.channel ?? "",
  channel_label: info.channelLabel ?? "",
  tag: info.tag,
  prerelease: info.prereleaseArg,
  title: title.replace(/[\r\n]+/g, " ").trim(),
};
appendFileSync(
  process.env.GITHUB_OUTPUT,
  Object.entries(outputs)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n") + "\n",
);
console.log(`准备发布 ${info.tag}（prerelease=${info.prereleaseArg}），标题：${outputs.title}`);
