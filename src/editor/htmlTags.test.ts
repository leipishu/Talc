import { describe, expect, it } from "vitest";
import { alignOf, attr, cssLength, ghModeClass, htmlBlockKind, scanTags } from "./htmlTags";

describe("HTML 标签解析", () => {
  it("属性名按边界匹配：data-src 不会被当成 src", () => {
    expect(attr(' src="a.png" data-src="b.png"', "src")).toBe("a.png");
    expect(attr(' data-src="b.png"', "src")).toBe("");
    expect(attr(" width='100%'", "width")).toBe("100%");
  });

  it("自闭合与注释里的标签都不误判", () => {
    const tags = scanTags('<img src="a.png" /> <!-- <b>x</b> --> <br>');
    expect(tags.map((tag) => tag.name)).toEqual(["img", "br"]);
    expect(tags[0]?.selfClosing).toBe(true);
  });

  it("对齐同时认 align 与 style", () => {
    expect(alignOf(' align="center"')).toBe("center");
    expect(alignOf(' style="text-align: right"')).toBe("right");
    expect(alignOf("")).toBe("");
  });

  it("尺寸：数字补 px，百分比与单位原样，乱写忽略", () => {
    expect(cssLength("88")).toBe("88px");
    expect(cssLength("100%")).toBe("100%");
    expect(cssLength("12.5em")).toBe("12.5em");
    expect(cssLength("auto")).toBe("");
    expect(cssLength(null)).toBe("");
  });

  it("GitHub 明暗模式图片后缀", () => {
    expect(ghModeClass("a.svg#gh-light-mode-only")).toBe("is-light-only");
    expect(ghModeClass("a.svg#gh-dark-mode-only")).toBe("is-dark-only");
    expect(ghModeClass("a.svg")).toBe("");
  });

  it("HTML 块的接管方式", () => {
    expect(htmlBlockKind("<table>")).toBe("table");
    expect(htmlBlockKind('<p align="center">')).toBe("html");
    expect(htmlBlockKind("<details>")).toBe("details");
    expect(htmlBlockKind("</details>")).toBe("raw");
    expect(htmlBlockKind("<!-- c -->")).toBe("raw");
  });
});
