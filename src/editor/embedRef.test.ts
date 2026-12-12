import { describe, expect, it } from "vitest";
import { embedOfWiki, imageSize, splitWikiInner } from "./embedRef";

/** `![[…]]` 的拆法与归类。
 *
 *  这一层决定了"这是图片还是笔记"：判错了，笔记嵌入就会变成一张指向 `.md`
 *  的破图（这正是重做之前的毛病），所以拆法单独测。 */

describe("splitWikiInner", () => {
  it("先拆别名，再拆小节：别名里的 # 不算标题", () => {
    expect(splitWikiInner("笔记#小节|别名")).toEqual({
      target: "笔记",
      sub: "小节",
      alias: "别名",
    });
    expect(splitWikiInner("笔记|C# 入门")).toEqual({
      target: "笔记",
      sub: null,
      alias: "C# 入门",
    });
  });

  it("空白别名当作没写", () => {
    expect(splitWikiInner("图.png|  ").alias).toBeNull();
  });
});

describe("imageSize", () => {
  it("认 300 与 300x200", () => {
    expect(imageSize("300")).toEqual({ width: 300, height: null });
    expect(imageSize("300x200")).toEqual({ width: 300, height: 200 });
  });

  it("不是数字就当替代文字", () => {
    expect(imageSize("架构图")).toBeNull();
    expect(imageSize("300px")).toBeNull();
    expect(imageSize(null)).toBeNull();
  });
});

describe("embedOfWiki", () => {
  it("按扩展名分开图片与笔记", () => {
    expect(embedOfWiki("assets/图.png", 0, 5).kind).toBe("image");
    expect(embedOfWiki("项目/设计", 0, 5).kind).toBe("note");
    expect(embedOfWiki("项目/设计.md", 0, 5).kind).toBe("note");
  });

  it("图片的尺寸走 width / height，不进 alt", () => {
    const ref = embedOfWiki("图.png|320", 0, 9);
    expect(ref).toMatchObject({ kind: "image", src: "图.png", width: 320, height: null, alt: "" });
  });

  it("非数字别名仍然是替代文字", () => {
    expect(embedOfWiki("图.png|架构图", 0, 12)).toMatchObject({ kind: "image", alt: "架构图" });
  });

  it("笔记的小节与块分开记", () => {
    expect(embedOfWiki("笔记#设计", 0, 8)).toMatchObject({
      kind: "note",
      target: "笔记",
      heading: "设计",
      block: null,
    });
    expect(embedOfWiki("笔记#^abc123", 0, 12)).toMatchObject({
      kind: "note",
      target: "笔记",
      heading: null,
      block: "abc123",
    });
  });

  it("空目标表示这一篇", () => {
    expect(embedOfWiki("#小节", 0, 5)).toMatchObject({ target: "", heading: "小节" });
  });
});
