import { describe, expect, it } from "vitest";
import { INLINE_TOKEN, parseTableLink } from "./inline";
import { fromTableData, htmlTable, scanHtmlTable } from "./html";

describe("表格内的链接", () => {
  it("行内标记把链接整段识别出来，而不是拆成源码文字", () => {
    expect("[链接](https://example.com)".match(INLINE_TOKEN)).toEqual([
      "[链接](https://example.com)",
    ]);
    expect("[[笔记|别名]]".match(INLINE_TOKEN)).toEqual(["[[笔记|别名]]"]);
    expect("![[图片.png]]".match(INLINE_TOKEN)).toBeNull();
  });

  it("普通链接与双链各按自己的语法解析", () => {
    expect(parseTableLink("[文档](https://example.com)")).toEqual({
      kind: "md",
      target: "https://example.com",
      label: "文档",
    });
    expect(parseTableLink("[[笔记|别名]]")).toEqual({
      kind: "wiki",
      target: "笔记",
      label: "别名",
    });
    expect(parseTableLink("[[笔记#标题]]")).toEqual({
      kind: "wiki",
      target: "笔记#标题",
      label: "笔记#标题",
    });
    expect(parseTableLink("**粗体**")).toBeNull();
  });

  it("转成 HTML 表格时带上正文链接的类名，并保留双链语法", () => {
    const source = fromTableData([["[文档](https://example.com)", "[[笔记|别名]]"]], []);
    const html = htmlTable(source);
    expect(html).toContain('class="cm-link"');
    expect(html).toContain('data-talc-link="table"');
    expect(html).toContain('class="cm-wikilink"');
    expect(html).toContain('data-wiki-target="笔记"');

    const back = scanHtmlTable(html);
    expect(back?.rows[0]).toEqual(["[文档](https://example.com)", "[[笔记|别名]]"]);
  });

  it("HTML 表格里的裸链接也补上正文样式类", () => {
    const raw =
      '<table><tbody><tr><td><a href="https://example.com">文档</a></td></tr></tbody></table>';
    const data = scanHtmlTable(raw);
    expect(data?.rows[0][0]).toBe("[文档](https://example.com)");
    if (!data) throw new Error("HTML 表格解析失败");
    const html = htmlTable(data);
    expect(html).toContain('class="cm-link"');
  });
});
