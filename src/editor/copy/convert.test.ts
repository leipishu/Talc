import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { convertSelection } from "./convert";
import { wordDocument } from "./html";
import type { CalloutLabels } from "./plain";

const labels: CalloutLabels = {
  note: "备注",
  tip: "提示",
  important: "重要",
  warning: "警告",
  caution: "危险",
};

function convert(doc: string, from = 0, to = doc.length) {
  const state = EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage })] });
  return convertSelection(state, from, to, { labels });
}

describe("复制转换：块级结构", () => {
  it("标题、粗体、斜体、删除线与行内代码", () => {
    const result = convert("# 标题 **粗** *斜* ~~删~~ `code`");
    expect(result.plain).toBe("标题 粗 斜 删 code");
    expect(result.fragment).toContain("<h1");
    expect(result.fragment).toContain("<strong>粗</strong>");
    expect(result.fragment).toContain("<em>斜</em>");
    expect(result.fragment).toContain("<s>删</s>");
    expect(result.fragment).toContain(">code</code>");
  });

  it("链接保留地址，图片转成 img 与 alt", () => {
    const result = convert("[文档](https://example.com) ![图](a.png)");
    expect(result.plain).toBe("文档 图");
    expect(result.fragment).toContain('href="https://example.com"');
    expect(result.fragment).toContain('<img src="a.png" alt="图"');
  });

  it("提示块去掉标记并在富文本里带色条与底色", () => {
    const result = convert("> [!IMPORTANT]\n> 重要内容\n>\n> 第二段");
    expect(result.plain).toBe("重要\n重要内容\n\n第二段");
    expect(result.fragment).toContain("border-left:3px solid #7b52d3");
    expect(result.fragment).toContain("background-color:#f3effc");
    expect(result.fragment).toContain(">重要</p>");
    expect(result.fragment).not.toContain("[!IMPORTANT]");
  });

  it("无序、有序与任务列表", () => {
    const result = convert("- 一\n- 二\n\n3. 甲\n4. 乙\n\n- [x] 完成\n- [ ] 未完成");
    expect(result.plain).toContain("- 一\n- 二");
    expect(result.plain).toContain("3. 甲\n4. 乙");
    expect(result.plain).toContain("☑ 完成\n☐ 未完成");
    expect(result.fragment).toContain("<ul");
    expect(result.fragment).toContain('<ol start="3"');
  });

  it("表格输出对齐与单元格", () => {
    const result = convert("| 列A | 列B |\n| --- | :---: |\n| a | **b** |");
    expect(result.plain).toBe("列A | 列B\na | b");
    expect(result.fragment).toContain("<table");
    expect(result.fragment).toContain("<th");
    expect(result.fragment).toContain("text-align:center");
    expect(result.fragment).toContain("<strong>b</strong>");
  });

  it("代码块保留原文并转义 HTML", () => {
    const result = convert("```js\nconst a = 1 < 2;\n```");
    expect(result.plain).toBe("const a = 1 < 2;");
    expect(result.fragment).toContain("<pre");
    expect(result.fragment).toContain("1 &lt; 2");
  });
});

describe("复制转换：行内与选区", () => {
  it("双链只留别名，脚注引用保留原样", () => {
    const result = convert("看 [[目标|别名]] 与 [^1]");
    expect(result.plain).toBe("看 别名 与 [^1]");
  });

  it("部分选区仍保留所在标题的格式", () => {
    const doc = "# 一级标题";
    const result = convert(doc, 2, 4);
    expect(result.plain).toBe("一级");
    expect(result.fragment).toContain("<h1");
  });

  it("部分选区落在粗体内部时仍输出粗体", () => {
    const doc = "前 **粗体** 后";
    const result = convert(doc, 4, 5);
    expect(result.plain).toBe("粗");
    expect(result.fragment).toContain("<strong>粗</strong>");
  });

  it("嵌套列表按层级缩进", () => {
    const result = convert("- 一\n  - 嵌套\n- 二");
    expect(result.plain).toBe("- 一\n  - 嵌套\n- 二");
    expect(result.fragment).toContain("<ul");
  });

  it("普通引用与嵌入图片", () => {
    const result = convert("> 引用内容\n\n![[图.png|300]]");
    expect(result.plain).toBe("引用内容\n\n🖼");
    expect(result.fragment).toContain("<blockquote");
    expect(result.fragment).toContain('<img src="图.png"');
  });

  it("缩进代码块去掉四格缩进", () => {
    const result = convert("    第一行\n    第二行");
    expect(result.plain).toBe("第一行\n第二行");
    expect(result.fragment).toContain("<pre");
  });

  it("VitePress 容器复制为纯文本与圆角富文本", () => {
    const result = convert("::: warning 注意\n**内容**\n:::");
    expect(result.plain).toBe("注意\n内容");
    expect(result.fragment).toContain("border-radius:8px");
    expect(result.fragment).toContain("background-color:#fdf5e8");
    expect(result.fragment).toContain("<strong>内容</strong>");
    expect(result.fragment).not.toContain(":::");
  });

  it("富文本文档声明 UTF-8 并包住片段", () => {
    const html = wordDocument("<p>你好</p>");
    expect(html).toContain('charset="utf-8"');
    expect(html).toContain("<!--StartFragment-->");
    expect(html).toContain("<p>你好</p>");
  });
});
