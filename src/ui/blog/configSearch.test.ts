import { describe, expect, it } from "vitest";
import type { ConfigEntry } from "../../ipc";
import { filterEntries, matches } from "./configSearch";

function entry(key: string, value: string | null): ConfigEntry {
  return {
    field: {
      key,
      label: `config.term.${key}`,
      summary: `config.term.${key}.summary`,
      kind: "text",
      example: null,
      options: [],
      risk: "safe",
      doc: null,
    },
    value,
    children: [],
    shape: value === null ? "absent" : "scalar",
    file: "hugo.toml",
    writable: true,
    known: true,
  };
}

describe("matches", () => {
  it("空查询命中全部", () => {
    expect(matches(entry("title", "博客"), "  ", "标题")).toBe(true);
  });

  it("标签、键名、当前值都算命中", () => {
    const item = entry("baseURL", "https://example.org/");
    expect(matches(item, "地址", "站点地址")).toBe(true);
    expect(matches(item, "baseurl", "站点地址")).toBe(true);
    expect(matches(item, "example", "站点地址")).toBe(true);
    expect(matches(item, "主题", "站点地址")).toBe(false);
  });

  it("多个词要全部命中", () => {
    const item = entry("baseURL", "https://example.org/");
    expect(matches(item, "站点 example", "站点地址")).toBe(true);
    expect(matches(item, "站点 主题", "站点地址")).toBe(false);
  });
});

describe("filterEntries", () => {
  it("按标签过滤并保留顺序", () => {
    const list = [entry("title", "博客"), entry("baseURL", "https://x/")];
    const kept = filterEntries(list, "地址", () => "站点地址");
    expect(kept).toHaveLength(2);

    const none = filterEntries(list, "主题", () => "站点地址");
    expect(none).toHaveLength(0);
  });
});
