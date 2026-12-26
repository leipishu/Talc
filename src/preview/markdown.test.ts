import { afterEach, describe, expect, it } from "vitest";
import type { FeatureFlags } from "../app/features";
import { setAssetPrefixes, setAssetRoot } from "../editor/assets";
import { renderArticle, renderNoteBody } from "./markdown";

const ALL: FeatureFlags = {
  math: true,
  mermaid: true,
  canvas: true,
  github: true,
  callout: true,
  container: true,
};
const NONE: FeatureFlags = {
  math: false,
  mermaid: false,
  canvas: false,
  github: false,
  callout: true,
  container: true,
};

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

  it("双链图片的尺寸写成属性", () => {
    setAssetRoot("/vault");
    const html = renderArticle("![[assets/a.png|320]]", NONE).html;
    expect(html).toContain('width="320"');
    expect(html).not.toContain('alt="320"');
  });

  it("引用式图片按定义解析，alt 保留", () => {
    const html = renderArticle(
      "![引用式图片][ref-image]\n\n[ref-image]: https://x.test/ref.png\n",
      NONE,
    ).html;
    expect(html).toContain('src="https://x.test/ref.png"');
    expect(html).toContain('alt="引用式图片"');
  });

  it("普通图片的 alt 也进入属性", () => {
    expect(renderArticle("![说明](https://x.test/a.png)", NONE).html).toContain('alt="说明"');
  });
});

describe("相对路径与原始 HTML 图片", () => {
  it("Markdown 图片按当前文档目录解析，双链图片仍按库根", () => {
    setAssetRoot("/blog");
    const md = renderArticle("![图](assets/a.png)", NONE, "posts/a.md").html;
    expect(md).toContain('src="/blog/posts/assets/a.png"');
    expect(md).toContain('data-talc-src="assets/a.png"');

    const wiki = renderArticle("![[assets/a.png]]", NONE, "posts/a.md").html;
    expect(wiki).toContain('src="/blog/assets/a.png"');
    expect(wiki).toContain('data-root-relative="1"');
  });

  it("HTML 块里的图片同样解析，width 百分比转成 CSS，明暗后缀加类", () => {
    setAssetRoot("/blog");
    const html = renderArticle(
      '<p align="center">\n  <img src="assets/feature-grid.svg#gh-dark-mode-only" width="100%" />\n</p>',
      NONE,
      "docs/guide.md",
    ).html;
    expect(html).toContain('src="/blog/docs/assets/feature-grid.svg"');
    expect(html).toContain('data-talc-src="assets/feature-grid.svg#gh-dark-mode-only"');
    expect(html).toContain("width:100%");
    expect(html).toContain("is-dark-only");
    expect(html).not.toContain('width="100%"');
  });
});

describe("笔记嵌入", () => {
  it("笔记目标留成占位元素，不再当图片", () => {
    const html = renderArticle("![[项目/设计]]", NONE).html;
    expect(html).toContain('data-note-embed="项目/设计"');
    expect(html).not.toContain("<img");
  });

  it("小节与块记在 data-note-sub 上", () => {
    expect(renderArticle("![[设计#约束]]", NONE).html).toContain('data-note-sub="约束"');
    expect(renderArticle("![[设计#^abc123]]", NONE).html).toContain('data-note-sub="^abc123"');
  });

  it("别名不进标题以外的属性，双链仍然转成链接", () => {
    const html = renderArticle("![[设计|另一个名字]]", NONE).html;
    expect(html).toContain('data-note-alias="另一个名字"');
    expect(renderArticle("[[设计]]", NONE).html).toContain("#wikilink:");
  });

  it("行内代码里的嵌入保持原样", () => {
    const html = renderArticle("`![[笔记]]`", NONE).html;
    expect(html).not.toContain("data-note-embed");
  });

  it("块标识不出现在嵌入正文里", () => {
    expect(renderNoteBody("要嵌的段落。 ^abc123\n", NONE)).toContain("要嵌的段落。");
    expect(renderNoteBody("要嵌的段落。 ^abc123\n", NONE)).not.toContain("abc123");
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

describe("长文格式回归（test/long.md）", () => {
  it("自动链接、邮箱、裸 URL、裸域名都保留文字", () => {
    const html = renderArticle(
      "自动链接：<https://www.rust-lang.org/>\n\n裸 URL：https://example.com/path?q=rust&lang=zh\n",
      NONE,
    ).html;
    expect(html).toContain(">https://www.rust-lang.org/<");
    expect(html).toContain(">https://example.com/path?q=rust&amp;lang=zh<");
  });

  it("脚注按引用顺序编号，文末成节", () => {
    const html = renderArticle("第一[^b]，第二[^a]。\n\n[^a]: A\n[^b]: B\n", NONE).html;
    expect(html).toContain('id="fnref-1"');
    expect(html).toContain('<li id="fn-1"><a class="cm-fn cm-sup" href="#fnref-1">1</a> B</li>');
    expect(html).toContain('<li id="fn-2"><a class="cm-fn cm-sup" href="#fnref-2">2</a> A</li>');
    // 定义行本身不该出现在正文里，也不带回链箭头
    expect(html).not.toContain("[^a]:");
    expect(html).not.toContain("↩");
    expect(html).not.toContain("fn-back");
  });

  it("同一条脚注被多次引用时，引用元素 id 不重复", () => {
    const html = renderArticle("第一[^1]，又见[^1]。\n\n[^1]: A\n", NONE).html;
    expect(html).toContain('id="fnref-1"');
    expect(html).toContain('id="fnref-1-2"');
  });

  it("行内 HTML 映射成排版标签，注释不出现", () => {
    const html = renderArticle(
      "<b>粗</b>、<i>斜</i>、<kbd>Ctrl</kbd>、<mark>高亮</mark>、H<sub>2</sub>O、x<sup>2</sup>。\n\n<!-- 注释 -->\n",
      NONE,
    ).html;
    expect(html).toContain("<strong>粗</strong>");
    expect(html).toContain("<em>斜</em>");
    expect(html).toContain("<kbd>Ctrl</kbd>");
    expect(html).toContain("<mark>高亮</mark>");
    expect(html).toContain("H<sub>2</sub>O");
    expect(html).not.toContain("<!--");
  });

  it("details 块内的 Markdown 仍然按 Markdown 解析", () => {
    const html = renderArticle(
      "<details>\n<summary>展开</summary>\n\n- 条目\n\n</details>\n",
      NONE,
    ).html;
    expect(html).toContain("<details>");
    expect(html).toContain("<summary>展开</summary>");
    expect(html).toContain("<li>条目</li>");
  });

  it("javascript: 链接不会进入产物", () => {
    const html = renderArticle('<a href="javascript:alert(1)">x</a>', NONE).html;
    expect(html).not.toContain("javascript:");
  });

  it("任务列表渲染成复选框", () => {
    const html = renderArticle("- [x] 做完\n- [ ] 未做\n", NONE).html;
    expect(html).toContain('class="task-check" disabled checked');
    expect(html).toContain('class="task-check" disabled>');
    expect(html).not.toContain("[x]");
  });

  it("连续两个块级公式都成为独立块", () => {
    const html = renderArticle("$$\na\n$$\n\n$$\nb\n$$", ALL).html;
    expect(html.match(/data-ext-math/g)?.length).toBe(2);
  });
});

describe("GitHub 提示块", () => {
  it("输出图标与本地化标题，并去掉首行标记", () => {
    const html = renderArticle("> [!IMPORTANT]\n> 正文", NONE, undefined, {
      important: "Important",
    }).html;
    expect(html).toContain('class="callout callout--important"');
    expect(html).toContain('class="is-callout-title"');
    expect(html).toContain("<svg");
    expect(html).toContain(">Important</span>");
    expect(html).not.toContain("[!IMPORTANT]");
  });

  it("扩展关闭时退回普通引用", () => {
    const html = renderArticle("> [!NOTE]\n> 正文", { ...NONE, callout: false }).html;
    expect(html).not.toContain("callout");
    expect(html).not.toContain("is-callout-title");
  });
});

describe("VitePress / VuePress 容器", () => {
  it("渲染圆角容器、标题与正文", () => {
    const html = renderArticle("::: warning\n**注意** 内容\n:::", NONE, undefined, {
      warning: "Warning",
    }).html;
    expect(html).toContain('class="callout callout--warning is-container"');
    expect(html).toContain('class="is-callout-title"');
    expect(html).toContain(">Warning</span>");
    expect(html).toContain("<strong>注意</strong>");
    expect(html).not.toContain("::: warning");
  });

  it("自定义标题优先于默认文案", () => {
    const html = renderArticle("::: tip 小技巧\n正文\n:::", NONE).html;
    expect(html).toContain(">小技巧</span>");
  });

  it("关闭容器扩展后保留原文", () => {
    const html = renderArticle("::: tip\n正文\n:::", { ...NONE, container: false }).html;
    expect(html).not.toContain("is-container");
    expect(html).toContain("::: tip");
  });

  it("围栏代码块里的 ::: 不当作容器", () => {
    const html = renderArticle("```md\n::: tip\n正文\n:::\n```", NONE).html;
    expect(html).not.toContain("is-container");
    expect(html).toContain("::: tip");
  });
});

describe("中文标点紧贴强调标记", () => {
  it("书名号、引号、句读紧贴闭标记时仍能渲染", () => {
    expect(renderArticle("**《标题》**说", NONE).html).toContain("<strong>《标题》</strong>说");
    expect(renderArticle("**“引号”**说", NONE).html).toContain("<strong>“引号”</strong>说");
    expect(renderArticle("**你好。**世界", NONE).html).toContain("<strong>你好。</strong>世界");
    expect(renderArticle("前面**（括号）**后面", NONE).html).toContain(
      "前面<strong>（括号）</strong>后面",
    );
  });

  it("标点与标记之间多出空格时也能渲染", () => {
    expect(renderArticle("*《生化危机》 *", NONE).html).toContain("<em>《生化危机》 </em>");
    expect(renderArticle("前* 《生化危机》*", NONE).html).toContain("前<em> 《生化危机》</em>");
    expect(renderArticle("**《生化危机》 **", NONE).html).toContain(
      "<strong>《生化危机》 </strong>",
    );
  });

  it("删除线同样放宽", () => {
    expect(renderArticle("~~《标题》~~后面", NONE).html).toContain("<s>《标题》</s>后面");
  });

  it("空白规则与下划线词内规则不变", () => {
    expect(renderArticle("a * b * c", NONE).html).toContain("a * b * c");
    expect(renderArticle("foo_bar_baz", NONE).html).toContain("foo_bar_baz");
    expect(renderArticle("foo_bar_baz", NONE).html).not.toContain("<em>");
  });
});

describe("重叠格式的干净 Markdown 输出", () => {
  it("粗体与斜体区间重叠时预览渲染与目标一致", () => {
    expect(renderArticle("***招股***_书自己披_***露***", NONE).html).toContain(
      "<em><strong>招股</strong></em><em>书自己披</em><em><strong>露</strong></em>",
    );
    expect(renderArticle("**招股**__*书自己*__披露", NONE).html).toContain(
      "<strong>招股</strong><strong><em>书自己</em></strong>披露",
    );
    expect(renderArticle("**~~招股书自己披露~~**", NONE).html).toContain(
      "<strong><s>招股书自己披露</s></strong>",
    );
  });
});

describe("块级渲染", () => {
  it("按顶层块拆分并带出源行号（含 front-matter 偏移）", () => {
    const article = renderArticle("---\ntitle: 标题\n---\n\n第一段\n\n## 二级\n\n第二段\n", NONE);
    expect(article.blocks.map((block) => block.line)).toEqual([4, 6, 8]);
    expect(article.blocks[0]?.html).toContain("第一段");
    expect(article.blocks[1]?.html).toContain("<h2>二级</h2>");
    expect(article.blocks.map((block) => block.html).join("")).toBe(article.html);
  });

  it("没有 front-matter 时从第 0 行起算", () => {
    const article = renderArticle("# 标题\n\n正文\n", NONE);
    expect(article.blocks.map((block) => block.line)).toEqual([0, 2]);
  });
});
