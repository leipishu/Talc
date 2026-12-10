import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import enUS from "./en-US.json";
import zhCN from "./zh-CN.json";

/** 配置字典在 Rust 里，文案在 JSON 里。两边靠字符串键对齐，
 *  这里把字典源码扫一遍，保证没有「有键无文案」的漏网之鱼。 */
const DIR = "src-tauri/crates/talc-site/src/dict";

const dictionaries: Record<string, string>[] = [
  zhCN as Record<string, string>,
  enUS as Record<string, string>,
];

function dictionaryKeys(): string[] {
  return readdirSync(DIR)
    .filter((name) => name.endsWith(".rs"))
    .flatMap((name) => {
      const text = readFileSync(join(DIR, name), "utf8");
      return [...text.matchAll(/"(config\.[a-z0-9_.]+)"/g)].map((hit) => hit[1]);
    });
}

describe("配置字典的文案覆盖", () => {
  it("扫得到字典条目", () => {
    expect(dictionaryKeys().length).toBeGreaterThan(50);
  });

  it("每个键都有标签与说明，中英文都不缺", () => {
    const missing: string[] = [];
    for (const key of dictionaryKeys()) {
      for (const dictionary of dictionaries) {
        if (!(key in dictionary)) missing.push(key);
        if (!(`${key}.summary` in dictionary)) missing.push(`${key}.summary`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });
});
