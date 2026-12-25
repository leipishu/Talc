import { describe, expect, it } from "vitest";
import {
  groupLocalePairs,
  localeLabel,
  localeOf,
  orderLocalePairs,
  translationKeyOf,
} from "./locale";

describe("localeOf", () => {
  it("识别语言目录前缀", () => {
    expect(localeOf("en/guide/faq.md")).toEqual({
      code: "en",
      label: "EN",
      key: "guide/faq.md",
    });
    expect(localeOf("zh-CN/guide/faq.md")).toEqual({
      code: "zh-cn",
      label: "中文",
      key: "guide/faq.md",
    });
  });

  it("识别文件名里的语言后缀", () => {
    expect(localeOf("guide/faq.en.md")).toEqual({
      code: "en",
      label: "EN",
      key: "guide/faq.md",
    });
  });

  it("默认语言与普通目录不误判", () => {
    expect(localeOf("guide/faq.md")).toBeNull();
    expect(localeOf("docs/vercel.md")).toBeNull();
    expect(localeOf("go/index.md")).toBeNull();
    expect(localeOf("index.md")).toBeNull();
  });
});

describe("orderLocalePairs", () => {
  it("同一篇的中英文排在一起，默认语言在前", () => {
    const items = [
      { path: "en/features/git.md" },
      { path: "en/guide/faq.md" },
      { path: "features/git.md" },
      { path: "guide/faq.md" },
    ];
    expect(orderLocalePairs(items).map((item) => item.path)).toEqual([
      "features/git.md",
      "en/features/git.md",
      "guide/faq.md",
      "en/guide/faq.md",
    ]);
  });

  it("没有译文的条目保持原顺序", () => {
    const items = [{ path: "b.md" }, { path: "a.md" }, { path: "en/b.md" }];
    expect(orderLocalePairs(items).map((item) => item.path)).toEqual(["b.md", "en/b.md", "a.md"]);
  });
});

describe("groupLocalePairs", () => {
  it("同一翻译键收成一组，默认语言为主条，其余语言为子条", () => {
    const items = [
      { path: "en/guide/faq.md" },
      { path: "guide/faq.md" },
      { path: "ja/guide/faq.md" },
      { path: "solo.md" },
    ];
    const groups = groupLocalePairs(items);
    expect(groups.map((group) => group.key)).toEqual(["guide/faq.md", "solo.md"]);
    expect(groups[0]?.primary.path).toBe("guide/faq.md");
    expect(groups[0]?.siblings.map((item) => item.path)).toEqual([
      "en/guide/faq.md",
      "ja/guide/faq.md",
    ]);
    expect(groups[1]?.siblings).toEqual([]);
  });
});

describe("localeLabel", () => {
  it("绝对路径按仓库根换算后再识别语言", () => {
    expect(localeLabel("D:/site/en/guide/faq.md", "D:/site")).toBe("EN");
    expect(localeLabel("D:/site/guide/faq.md", "D:/site")).toBeNull();
    expect(localeLabel(null)).toBeNull();
  });

  it("翻译键对默认语言就是路径本身", () => {
    expect(translationKeyOf("en/guide/faq.md")).toBe("guide/faq.md");
    expect(translationKeyOf("guide/faq.md")).toBe("guide/faq.md");
  });
});
