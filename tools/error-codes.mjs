#!/usr/bin/env node
// 从 Rust 的错误码目录生成前端联合类型。
//
//   pnpm gen:codes     # 重新生成 src/ipc/codes.ts
//   pnpm check:codes   # CI：生成的产物与源码不一致就失败
//
// 唯一事实源是 `src-tauri/crates/talc-core/src/codes.rs`。前端不手写码表：
// 手写的副本一旦落后，用户看到的就是兜底文案，而编译器不会报错。

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const SOURCE = "src-tauri/crates/talc-core/src/codes.rs";
const TARGET = "src/ipc/codes.ts";

const source = readFileSync(SOURCE, "utf8");
const codes = [...source.matchAll(/^\s{4}[A-Z0-9_]+ => "([^"]+)",$/gm)].map((m) => m[1]);

if (codes.length === 0) {
  console.error(`没有在 ${SOURCE} 里找到错误码：宏的写法变了？`);
  process.exit(1);
}

const generated = `/** 由 \`pnpm gen:codes\` 从 \`${SOURCE}\` 生成，不要手改。
 *
 *  新增错误码：先在 Rust 的 \`codes.rs\` 加一行，再跑生成脚本，最后在两个
 *  语言包里补 \`errors.<code>\` 文案。缺文案会被 \`pnpm check:codes\` 拦下。 */

export const ERROR_CODES = [
${codes.map((code) => `  "${code}",`).join("\n")}
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const KNOWN = new Set<string>(ERROR_CODES);

/** 把任意字符串收窄成已知错误码；不认识的一律落到 \`unknown\`。 */
export function asErrorCode(value: unknown): ErrorCode | "unknown" {
  return typeof value === "string" && KNOWN.has(value) ? (value as ErrorCode) : "unknown";
}
`;

const check = process.argv.includes("--check");

/** 每个码都必须有文案：前端只查表，没有词条就掉进兜底。 */
function missingMessages() {
  const missing = [];
  for (const locale of ["zh-CN", "en-US"]) {
    const dictionary = JSON.parse(readFileSync(`src/i18n/${locale}.json`, "utf8"));
    for (const code of [...codes, "unknown"]) {
      if (typeof dictionary[`errors.${code}`] !== "string") {
        missing.push(`${locale}: errors.${code}`);
      }
    }
  }
  return missing;
}

const missing = missingMessages();
if (missing.length > 0) {
  console.error("以下错误码缺文案：\n");
  for (const item of missing) console.error(`  ${item}`);
  console.error("\n在两个语言包里补上 `errors.<code>`，文案要说人话，不要把码本身写进去。");
  process.exit(1);
}

if (check) {
  const current = existsSync(TARGET) ? readFileSync(TARGET, "utf8") : "";
  if (current !== generated) {
    console.error(`${TARGET} 与 ${SOURCE} 不一致：跑 \`pnpm gen:codes\` 并提交产物。`);
    process.exit(1);
  }
  console.log(`错误码一致：${codes.length} 个`);
} else {
  writeFileSync(TARGET, generated);
  console.log(`已生成 ${TARGET}：${codes.length} 个错误码`);
}
