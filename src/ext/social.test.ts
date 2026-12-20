import { describe, expect, it } from "vitest";
import { EMOJI, replaceShortcodes, scanShortcodes } from "./emoji";
import {
  githubSource,
  normalizeGithubLogin,
  normalizeGithubNumber,
  normalizeGithubProject,
  scanGithubLinks,
} from "./github";
import { renderArticle } from "../preview/markdown";
import type { FeatureFlags } from "../app/features";

const NONE: FeatureFlags = {
  math: false,
  mermaid: false,
  canvas: false,
  github: false,
  callout: false,
  container: false,
};
const GH: FeatureFlags = { ...NONE, github: true };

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

describe("GitHub 语法", () => {
  it("只认写全标记的形式，裸 @ 与 # 不动", () => {
    const found = scanGithubLinks("提及 @[gh-user]octocat 和 @a@b.com、#12", 0);
    expect(found).toHaveLength(1);
    expect(found[0].label).toBe("@octocat");
    expect(found[0].href).toBe("https://github.com/octocat");
  });

  it("issue / PR 等价：都指向统一编号空间，直观文字只有编号", () => {
    const found = scanGithubLinks(
      '#[gh-issue ; proj="https://github.com/o/r/"]12 和 #[gh-pr ; proj="https://github.com/o/r"]34',
      0,
    );
    expect(found.map((item) => item.href)).toEqual([
      "https://github.com/o/r/issues/12",
      "https://github.com/o/r/issues/34",
    ]);
    expect(found.map((item) => item.label)).toEqual(["#12", "#34"]);
  });

  it("预览在开关打开时出链接，关掉时原样保留", () => {
    const html = renderArticle("看 @[gh-user]octocat", GH).html;
    expect(html).toContain('href="https://github.com/octocat"');
    expect(html).toContain(">@octocat<");
    const off = renderArticle("看 @[gh-user]octocat", NONE).html;
    expect(off).not.toContain("github.com/octocat");
    expect(off).toContain("@[gh-user]octocat");
  });

  it("链接文字里的语法不再套一层链接", () => {
    const html = renderArticle("[看 @[gh-user]octocat](https://example.com)", GH).html;
    expect(html.match(/<a /g)?.length).toBe(1);
  });

  it("编辑输入归一化：用户名、项目、序号", () => {
    expect(normalizeGithubLogin(" @octocat ")).toBe("octocat");
    expect(normalizeGithubLogin("bad name")).toBeNull();
    expect(normalizeGithubNumber(" ##123 ")).toBe("123");
    expect(normalizeGithubNumber("abc")).toBeNull();
    expect(normalizeGithubProject(" leipishu/Talc ")).toBe("https://github.com/leipishu/Talc");
    expect(normalizeGithubProject("https://github.com/leipishu/Talc.git/")).toBe(
      "https://github.com/leipishu/Talc",
    );
    expect(normalizeGithubProject("https://github.com/o/r/issues/12")).toBe(
      "https://github.com/o/r",
    );
    expect(normalizeGithubProject("javascript:alert(1)")).toBeNull();
  });

  it("归一化后的值能拼回可解析的源码", () => {
    const login = normalizeGithubLogin("@octocat") ?? "";
    const project = normalizeGithubProject("o/r") ?? "";
    const number = normalizeGithubNumber("#12") ?? "";
    expect(githubSource("user", login)).toBe("@[gh-user]octocat");
    expect(githubSource("issue", number, project)).toBe(
      '#[gh-issue ; proj="https://github.com/o/r"]12',
    );
    expect(scanGithubLinks(githubSource("pr", number, project), 0)[0]?.href).toBe(
      "https://github.com/o/r/issues/12",
    );
  });
});

describe("GitHub 预览", () => {
  it("issue / PR 语法里的项目地址不会被 linkify 拆开", () => {
    const html = renderArticle(
      '- #[gh-issue ; proj="https://github.com/leipishu/Talc"]123\n- @[gh-user]leipishu',
      GH,
    ).html;
    expect(html).toContain('href="https://github.com/leipishu/Talc/issues/123"');
    expect(html).toContain(">#123</a>");
    expect(html).not.toContain('href="https://github.com/leipishu/Talc"');
    expect(html).toContain('href="https://github.com/leipishu"');
  });
});
