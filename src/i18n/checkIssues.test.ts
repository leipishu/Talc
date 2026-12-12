import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import enUS from "./en-US.json";
import zhCN from "./zh-CN.json";

/** 检查项的 code 在 Rust、句子在前端（`check.issue.<code>`）。
 *  以前 Rust 直接吐中文句子，切到英文界面这一栏还是中文；
 *  现在两边靠字符串键对齐，这里把 `check.rs` 扫一遍，保证没有
 *  「有 code 无文案」和「code 改名后留下的孤儿文案」。 */
const SOURCE = "src-tauri/crates/talc-site/src/check.rs";
const PREFIX = "check.issue.";

const dictionaries: Record<string, string>[] = [
  zhCN as Record<string, string>,
  enUS as Record<string, string>,
];

/** 源码里的 code 字面量（含测试里的断言，与产出的是同一批）。 */
function issueCodes(): string[] {
  const text = readFileSync(SOURCE, "utf8");
  return [...new Set([...text.matchAll(/"(check\.[a-z0-9_]+)"/g)].map((hit) => hit[1]))];
}

/** `check.missing_image` → `check.issue.missing_image`。 */
function messageKey(code: string): string {
  return `${PREFIX}${code.replace(/^check\./, "")}`;
}

function messageCodes(dictionary: Record<string, string>): string[] {
  return Object.keys(dictionary)
    .filter((key) => key.startsWith(PREFIX))
    .map((key) => key.slice(PREFIX.length));
}

describe("检查项的文案覆盖", () => {
  it("扫得到 code", () => {
    expect(issueCodes().length).toBeGreaterThan(3);
  });

  it("每个 code 都有中英文案", () => {
    const missing: string[] = [];
    for (const code of issueCodes()) {
      for (const dictionary of dictionaries) {
        if (!(messageKey(code) in dictionary)) missing.push(code);
      }
    }
    expect(missing).toEqual([]);
  });

  it("没有多余的文案键", () => {
    const names = new Set(issueCodes().map((code) => code.replace(/^check\./, "")));
    const orphans = messageCodes(zhCN as Record<string, string>).filter((name) => !names.has(name));
    expect(orphans).toEqual([]);
  });
});
