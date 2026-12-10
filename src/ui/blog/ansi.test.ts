import { describe, expect, it } from "vitest";
import { parseAnsi } from "./ansi";

describe("parseAnsi", () => {
  it("把颜色翻译成段", () => {
    const spans = parseAnsi("\u001b[32mINFO \u001b[39m Hexo is running");
    expect(spans).toHaveLength(2);
    expect(spans[0]).toEqual({ text: "INFO ", color: "#98c379", bold: false, underline: false });
    expect(spans[1].text).toBe(" Hexo is running");
    expect(spans[1].color).toBeUndefined();
  });

  it("认识下划线", () => {
    const spans = parseAnsi("at \u001b[4mhttp://localhost:4000/\u001b[24m .");
    const link = spans.find((span) => span.underline);
    expect(link?.text).toBe("http://localhost:4000/");
    // 终止序列之后不该再有下划线
    expect(spans[spans.length - 1].underline).toBe(false);
  });

  it("没有转义时就是一段纯文本", () => {
    expect(parseAnsi("plain line")).toEqual([
      { text: "plain line", color: undefined, bold: false, underline: false },
    ]);
  });

  it("丢掉非颜色的控制序列", () => {
    expect(parseAnsi("\u001b[2Khello")[0].text).toBe("hello");
  });
});
