import { describe, expect, it } from "vitest";
import { plainText, wordStats } from "./wordCount";

describe("plainText：剔除 Markdown / HTML 语法", () => {
  it("标题、强调、删除线、行内代码只留正文", () => {
    expect(plainText("# 标题\n**粗体** *斜体* ~~删除~~ `代码`")).toBe(
      "标题\n\n粗体 斜体 删除 代码",
    );
  });

  it("链接只留标题，图片只留 alt，地址不进统计", () => {
    const text = plainText("[链接文字](https://example.com/a.png) ![图片说明](img.png)");
    expect(text).toContain("链接文字");
    expect(text).toContain("图片说明");
    expect(text).not.toContain("example.com");
    expect(text).not.toContain("img.png");
  });

  it("列表、引用、表格、分割线的标记全部去掉", () => {
    const text = plainText("- 列表项\n1. 有序\n> 引用\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n---\n");
    expect(text).toContain("列表项");
    expect(text).toContain("有序");
    expect(text).toContain("引用");
    for (const mark of ["|", "---", ">", "1. "]) expect(text).not.toContain(mark);
  });

  it("围栏代码块保留正文、丢掉围栏与语言标记", () => {
    const text = plainText("```js\nlet x = 1;\n```");
    expect(text).toContain("let x = 1;");
    expect(text).not.toContain("```");
    expect(text).not.toContain("js\n");
  });

  it("HTML 标签与实体只留文字内容", () => {
    const text = plainText("<div>hello&nbsp;world</div>");
    expect(text).toContain("hello world");
    expect(text).not.toContain("<div>");
    expect(text).not.toContain("&nbsp;");
  });

  it("应用语法：双链留别名、容器与提示块标记去掉", () => {
    const text = plainText("[[目标|别名]] [!NOTE] 提示\n::: tip 标题\n正文\n:::");
    expect(text).toContain("别名");
    expect(text).toContain("正文");
    expect(text).not.toContain("[!NOTE]");
    expect(text).not.toContain(":::");
    expect(text).not.toContain("目标");
  });

  it("围栏代码里的双链不会被当成链接改写", () => {
    expect(plainText("```\n[[原样]]\n```")).toContain("[[原样]]");
  });
});

describe("wordStats：与 Word 口径一致", () => {
  it("字数 = 中文字符和朝鲜语单词 + 非中文单词", () => {
    const s = wordStats("你好世界 hello world 2026");
    expect(s.nonChineseWords).toBe(3);
    expect(s.chineseChars).toBe(4);
    expect(s.words).toBe(7);
    expect(s.englishChars).toBe(10);
    expect(s.numbersAndPunctuation).toBe(4);
  });

  it("中文标点计入字数与中文字符数（Word 的实际口径）", () => {
    const s = wordStats("你好，世界！");
    expect(s.chineseChars).toBe(6); // 4 汉字 + 2 中文标点
    expect(s.words).toBe(6);
    expect(s.charsIncludingPunctuation).toBe(6);
    expect(s.charsExcludingPunctuation).toBe(4);
    expect(s.numbersAndPunctuation).toBe(2);
  });

  it("Markdown 语法字符一律不进主统计", () => {
    const s = wordStats("# 标题\n**粗体** [链接](https://a.com)");
    expect(s.words).toBe(6);
    expect(s.chineseChars).toBe(6);
    // 空白仍计入「含标点 / 不含标点」的字符数
    expect(s.charsExcludingPunctuation).toBe(7);
    // 原文字符数按原文计，含被剔除的语法字符，因此更大
    expect(s.rawChars).toBeGreaterThan(s.charsIncludingPunctuation);
  });

  it("原文字符数基于原文，且只有字符数一种对照值", () => {
    const source = "**粗体**";
    const s = wordStats(source);
    // 对照项是原文字符数（含语法），不是按词数；两者口径不再混淆
    expect(s.rawChars).toBe(source.length);
    expect(s.words).toBe(2);
    expect("rawWords" in s).toBe(false);
  });

  it("字符数（计空格 / 不计空格）对齐 Word：软换行折成空格，换行本身不算字符", () => {
    const s = wordStats("甲 乙\n丙");
    expect(s.charsWithoutSpaces).toBe(3); // 甲乙丙
    // Word 导出把软换行折成一个空格：甲␠乙␠丙
    expect(s.charsWithSpaces).toBe(5);
  });

  it("弯引号按半角成词、破折号两边都不计、全角标点算中文词", () => {
    // 已用真实 md 与其 Word 导出逐字符核对（字数 915 / 中文 864 / 非中文 51）
    const quotes = wordStats("“好”"); // 弯引号 U+201C/D 是半角，各成一个非中文词；汉字一个中文词
    expect(quotes.chineseChars).toBe(1);
    expect(quotes.nonChineseWords).toBe(2);
    expect(quotes.words).toBe(3);

    const dash = wordStats("好——好"); // 破折号既不是中文词，也不成半角词
    expect(dash.chineseChars).toBe(2);
    expect(dash.nonChineseWords).toBe(0);
    expect(dash.words).toBe(2);

    const full = wordStats("他说：这是。"); // 全角冒号/句号算中文词
    expect(full.chineseChars).toBe(6);
    expect(full.words).toBe(6);

    const half = wordStats("他说：“这是PPT。”"); // PPT 与两侧弯引号分属三个非中文词
    expect(half.nonChineseWords).toBe(3);
    expect(half.words).toBe(9);
  });

  it("空文档全为 0", () => {
    const s = wordStats("");
    expect(s.words).toBe(0);
    expect(s.charsIncludingPunctuation).toBe(0);
    expect(s.rawChars).toBe(0);
  });
});
