import { afterEach, describe, expect, it } from "vitest";
import type { FeatureFlags } from "../app/features";
import { setAssetPrefixes, setAssetRoot } from "../editor/assets";
import { renderArticle } from "./markdown";

const ALL: FeatureFlags = { math: true, mermaid: true, canvas: true };
const NONE: FeatureFlags = { math: false, mermaid: false, canvas: false };

afterEach(() => {
  setAssetRoot(null);
  setAssetPrefixes(null);
});

describe("图片引用", () => {
  it("相对路径按库根解析", () => {
    setAssetRoot("/vault");
    expect(renderArticle("![](assets/a.png)", NONE).html).toContain('src="/vault/assets/a.png"');
  });

  it("站点静态目录按前缀映射回仓库", () => {
    setAssetRoot("/blog");
    setAssetPrefixes([{ url: "/images", path: "static/images" }]);
    expect(renderArticle("![图](/images/a.png)", NONE).html).toContain(
      'src="/blog/static/images/a.png"',
    );
  });

  it("网络图片原样保留，并延后加载", () => {
    const html = renderArticle("![图](https://x.test/a.png)", NONE).html;
    expect(html).toContain('src="https://x.test/a.png"');
    expect(html).toContain('loading="lazy"');
  });

  it("双链嵌入是图片，不是指向锚点的链接", () => {
    setAssetRoot("/vault");
    const html = renderArticle("![[assets/a.png]]", NONE).html;
    expect(html).toContain("<img");
    expect(html).toContain('src="/vault/assets/a.png"');
    expect(html).not.toContain("wikilink");
  });
});

describe("renderArticle 的扩展块", () => {
  it("开关打开时公式 / 图表 / 白板都输出占位块", () => {
    const math = renderArticle("$$\nx^2\n$$", ALL).html;
    expect(math).toContain('data-ext-math="1"');
    expect(math).toContain('data-code="x^2"');

    const mermaid = renderArticle("```mermaid\nflowchart TD\n  A --> B\n```", ALL).html;
    expect(mermaid).toContain('data-ext-mermaid="1"');

    const canvas = renderArticle('```canvas\n{"w":960,"elements":[]}\n```', ALL).html;
    expect(canvas).toContain('data-ext-canvas="1"');
  });

  it("开关关掉时退回普通代码块", () => {
    const html = renderArticle("```mermaid\nflowchart TD\n```", NONE).html;
    expect(html).not.toContain("data-ext-mermaid");
    expect(html).toContain("<pre");
  });

  it("行内公式渲染，货币写法不动", () => {
    expect(renderArticle("质能方程 $E = mc^2$ 很简洁", ALL).html).toContain("ext-math-inline");
    const price = renderArticle("这本书 $5 到 $10", ALL).html;
    expect(price).not.toContain("ext-math-inline");
    expect(price).toContain("$5");
  });

  it("转义属性里的引号与尖括号", () => {
    const html = renderArticle('```mermaid\ngraph TD\n  A["<b>"]\n```', ALL).html;
    expect(html).toContain("&quot;");
    expect(html).not.toContain('data-code="graph TD\n  A["');
  });
});
