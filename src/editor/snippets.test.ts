import { describe, expect, it } from "vitest";
import { SNIPPET_LIMITS, parseSnippets } from "./snippets";

describe("parseSnippets", () => {
  it("支持对象写法并去掉触发词的前导斜杠", () => {
    expect(parseSnippets('{"post": "---\\ntitle: ${title}\\n---\\n$0", "/note": "## $0"}')).toEqual(
      [
        { trigger: "post", body: "---\ntitle: ${title}\n---\n$0" },
        { trigger: "note", body: "## $0" },
      ],
    );
  });

  it("支持数组写法，忽略非法条目", () => {
    const raw = JSON.stringify([
      { trigger: "fig", body: "![${caption}](${path})" },
      { trigger: "", body: "x" },
      { trigger: "bad trigger", body: "x" },
      { trigger: "fig", body: "重复触发词丢弃" },
      { trigger: "nobody" },
      "not-an-object",
    ]);
    expect(parseSnippets(raw)).toEqual([{ trigger: "fig", body: "![${caption}](${path})" }]);
  });

  it("坏 JSON 与空配置返回空数组", () => {
    expect(parseSnippets("")).toEqual([]);
    expect(parseSnippets("{oops")).toEqual([]);
    expect(parseSnippets("42")).toEqual([]);
  });

  it("长度与数量受上限约束", () => {
    const longBody = "x".repeat(SNIPPET_LIMITS.body + 10);
    const parsed = parseSnippets(JSON.stringify({ a: longBody }));
    expect(parsed[0]?.body.length).toBe(SNIPPET_LIMITS.body);
    const many: Record<string, string> = {};
    for (let i = 0; i < SNIPPET_LIMITS.count + 5; i++) many[`t${i}`] = "body";
    expect(parseSnippets(JSON.stringify(many)).length).toBe(SNIPPET_LIMITS.count);
  });
});
