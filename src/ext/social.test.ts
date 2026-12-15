import { describe, expect, it } from "vitest";
import { EMOJI, replaceShortcodes, scanShortcodes } from "./emoji";
import { scanMentions } from "./github";
import { renderArticle } from "../preview/markdown";
import type { FeatureFlags } from "../app/features";

const NONE: FeatureFlags = { math: false, mermaid: false, canvas: false };

describe("emoji shortcode", () => {
  it("认识的换成字符，不认识的保持原样", () => {
    expect(replaceShortcodes(":rocket: 起飞")).toBe("🚀 起飞");
    expect(replaceShortcodes(":nosuchemoji:")).toBe(":nosuchemoji:");
    expect(replaceShortcodes("10:30 开会")).toBe("10:30 开会");
  });

  it("扫描结果带位置，且只收认识的", () => {
    const found = scanShortcodes("a :x: b :nope:", 10);
    expect(found).toHaveLength(1);
    expect(found[0].from).toBe(12);
    expect(found[0].emoji).toBe(EMOJI.x);
  });

  it("预览里渲染成字符", () => {
    expect(renderArticle(":rocket: :x:", NONE).html).toContain("🚀 ❌");
  });
});

describe("GitHub 提及", () => {
  it("空白或标点后的 @ 才是提及", () => {
    const found = scanMentions("提及：@octocat 和 a@b.com", 0);
    expect(found).toHaveLength(1);
    expect(found[0].login).toBe("octocat");
  });

  it("预览里渲染成 github.com 链接", () => {
    const html = renderArticle("提及：@octocat", NONE).html;
    expect(html).toContain('href="https://github.com/octocat"');
    expect(html).toContain(">@octocat<");
  });

  it("链接文字里的 @ 不再套一层链接", () => {
    const html = renderArticle("[看 @octocat](https://example.com)", NONE).html;
    expect(html.match(/<a /g)?.length).toBe(1);
  });
});
