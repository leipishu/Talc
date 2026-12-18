import { afterEach, describe, expect, it } from "vitest";
import {
  assetLabel,
  assetName,
  assetPaths,
  decodeUrl,
  isImagePath,
  assetPathOf,
  isAbsolutePath,
  isRemote,
  resolveAsset,
  setAssetPrefixes,
  setAssetRoot,
} from "./assets";

/** 图片地址解析：本地路径按库根拼、站点静态目录按前缀映射。
 *  博客正文里写的是 `/images/x.png`（构建后摊平到站点根），
 *  本地却要从 `static/images/x.png` 取——这一段错了，预览里就全是破图。 */

afterEach(() => {
  setAssetRoot(null);
  setAssetPrefixes(null);
});

describe("resolveAsset 的路径口径", () => {
  it("相对路径拼库根", () => {
    setAssetRoot("C:/vault");
    expect(assetPathOf("assets/a.png")).toBe("C:/vault/assets/a.png");
  });

  it("站点前缀优先于库根", () => {
    setAssetRoot("C:/blog");
    setAssetPrefixes([{ url: "/images", path: "static/images" }]);
    expect(assetPathOf("/images/a.png")).toBe("C:/blog/static/images/a.png");
  });

  it("更长的前缀先匹配", () => {
    setAssetRoot("/blog");
    setAssetPrefixes([
      { url: "/images", path: "static/images" },
      { url: "/images/icons", path: "static/icons" },
    ]);
    expect(assetPathOf("/images/icons/x.png")).toBe("/blog/static/icons/x.png");
    expect(assetPathOf("/images/y.png")).toBe("/blog/static/images/y.png");
  });

  it("远程地址没有本地路径", () => {
    setAssetRoot("C:/vault");
    expect(isRemote("https://x.test/a.png")).toBe(true);
    expect(assetPathOf("https://x.test/a.png")).toBeNull();
    expect(resolveAsset("https://x.test/a.png")).toBe("https://x.test/a.png");
  });

  it("绝对路径原样使用", () => {
    setAssetRoot("C:/vault");
    expect(isAbsolutePath("D:/pics/a.png")).toBe(true);
    expect(assetPathOf("D:/pics/a.png")).toBe("D:/pics/a.png");
  });

  it("取文件名给占位符用", () => {
    expect(assetName("/a/b/c.png")).toBe("c.png");
    expect(assetName("a.png")).toBe("a.png");
    expect(assetName("assets/dir/")).toBe("dir");
  });

  it("按扩展名认图片：查询串与大小写都不影响", () => {
    expect(isImagePath("assets/a.png")).toBe(true);
    expect(isImagePath("assets/A.JPG")).toBe(true);
    expect(isImagePath("https://img.test/a.webp?x=1")).toBe(true);
    expect(isImagePath("assets/a.svg")).toBe(true);
    expect(isImagePath("assets/a.md")).toBe(false);
    expect(isImagePath("assets/没有扩展名")).toBe(false);
    expect(isImagePath(null)).toBe(false);
  });

  it("整条地址的显示版解转义但保留结构", () => {
    expect(decodeUrl("https://img.test/04-%E9%94%AE%E5%B8%BD.jpg")).toBe(
      "https://img.test/04-键帽.jpg",
    );
    // 非法转义原样返回，不抛
    expect(decodeUrl("https://img.test/100%.png")).toBe("https://img.test/100%.png");
  });

  it("显示名把图床的百分号转义解回中文", () => {
    expect(
      assetLabel("https://img.test/04-%E9%94%AE%E5%B8%BD%E4%B8%8A%E7%9A%84%E7%81%B0.jpg"),
    ).toBe("04-键帽上的灰.jpg");
    expect(assetLabel("https://img.test/a.png?t=1#x")).toBe("a.png");
    // 文件名里真有 % 的时候不能解坏
    expect(assetLabel("assets/100%.png")).toBe("100%.png");
    // 解出来带分隔符的，仍然只显示最后一段
    expect(assetLabel("https://img.test/a%2Fb.jpg")).toBe("b.jpg");
  });
});

describe("相对路径与 HTML 图片地址", () => {
  it("锚点与查询串不进本地路径，百分号转义会解开", () => {
    setAssetRoot("C:/vault");
    expect(assetPathOf("docs/assets/feature-grid.svg#gh-light-mode-only")).toBe(
      "C:/vault/docs/assets/feature-grid.svg",
    );
    expect(assetPathOf("docs/assets/feature-grid.svg#gh-dark-mode-only")).toBe(
      "C:/vault/docs/assets/feature-grid.svg",
    );
    expect(assetPathOf("assets/a%20b.png?x=1")).toBe("C:/vault/assets/a b.png");
  });

  it("相对路径优先按文档目录解析，库根作为回退", () => {
    setAssetRoot("C:/vault");
    expect(assetPaths("assets/a.png", { base: "C:/vault/posts/2026/a.md" })).toEqual([
      "C:/vault/posts/2026/assets/a.png",
      "C:/vault/assets/a.png",
    ]);
    expect(assetPaths("../assets/a.png", { base: "C:/vault/posts/a.md" })).toEqual([
      "C:/vault/assets/a.png",
    ]);
    expect(assetPaths("assets/a.png", { base: "docs/guide.md" })).toEqual([
      "C:/vault/docs/assets/a.png",
      "C:/vault/assets/a.png",
    ]);
  });

  it("双链图片强制按库根解析", () => {
    setAssetRoot("C:/vault");
    expect(assetPaths("assets/a.png", { base: "C:/vault/posts/a.md", rootRelative: true })).toEqual(
      ["C:/vault/assets/a.png"],
    );
  });
});
