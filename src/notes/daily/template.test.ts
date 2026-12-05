import { describe, expect, it } from "vitest";
import { formatDate, isoDate, offsetDate, renderTemplate } from "./template";

/** 本地时间构造：断言只看年月日时分秒，不受运行机器的时区影响。 */
function at(year: number, month: number, day: number, time: [number, number, number] = [0, 0, 0]) {
  return new Date(year, month - 1, day, time[0], time[1], time[2]);
}

describe("formatDate：常用 token 与字面量混排", () => {
  it("补零写法", () => {
    expect(formatDate(at(2026, 12, 5, [9, 8, 7]), "YYYY-MM-DD HH:mm:ss")).toBe(
      "2026-12-05 09:08:07",
    );
  });

  it("单字母写法不补零", () => {
    expect(formatDate(at(2026, 12, 5, [9, 8, 7]), "YY-M-D H:m:s")).toBe("26-12-5 9:8:7");
  });

  it("中文与标点原样保留", () => {
    expect(formatDate(at(2026, 12, 5), "YYYY年MM月DD日")).toBe("2026年12月05日");
  });

  it("不认识的 token 原样留着，不悄悄吃掉", () => {
    expect(formatDate(at(2026, 12, 5), "QQ / YYYY")).toBe("QQ / 2026");
  });
});

describe("offsetDate / isoDate", () => {
  it("跨月、跨年交给 Date 处理", () => {
    expect(isoDate(offsetDate(at(2026, 1, 1), -1))).toBe("2025-12-31");
    expect(isoDate(offsetDate(at(2026, 12, 31), 1))).toBe("2027-01-01");
    expect(isoDate(offsetDate(at(2026, 3, 1), -1))).toBe("2026-02-28");
  });

  it("偏移不改动传进来的那个 Date", () => {
    const base = at(2026, 12, 5);
    offsetDate(base, 3);
    expect(isoDate(base)).toBe("2026-12-05");
  });
});

describe("renderTemplate：变量替换", () => {
  const ctx = { title: "周记", date: at(2026, 12, 5, [9, 8, 0]) };

  it.each([
    ["{{title}}", "周记"],
    ["{{date}}", "2026-12-05"],
    ["{{time}}", "09:08"],
    ["{{yesterday}}", "2026-12-04"],
    ["{{tomorrow}}", "2026-12-06"],
    ["{{date:YYYY/MM}}", "2026/12"],
    ["{{ date }}", "2026-12-05"],
  ])("%s → %s", (template, expected) => {
    expect(renderTemplate(template, ctx)).toBe(expected);
  });

  it("一篇模板里多个变量互不干扰", () => {
    expect(renderTemplate("# {{title}}\n\n{{date}} {{time}}\n", ctx)).toBe(
      "# 周记\n\n2026-12-05 09:08\n",
    );
  });

  it("不认识的变量保持原样：模板是用户写的，别替他删字", () => {
    expect(renderTemplate("{{unknown}} {{date}}", ctx)).toBe("{{unknown}} 2026-12-05");
  });

  it("没有变量的文本原样返回", () => {
    const text = "# 标题\n\n正文不用替换。\n";
    expect(renderTemplate(text, ctx)).toBe(text);
  });
});
