import { describe, expect, it } from "vitest";
import { dirtyRelPaths } from "./blogLinks";

describe("dirtyRelPaths", () => {
  it("只收集有未保存修改且位于仓库内的标签，并转成根相对路径", () => {
    const tabs = [
      { path: "D:/Blog/posts/a.md", dirty: true },
      { path: "D:/Blog/posts/b.md", dirty: false },
      { path: "D:/Other/c.md", dirty: true },
      { path: null, dirty: true },
      { path: "D://Blog//posts//d.md", dirty: true },
    ];
    expect(dirtyRelPaths(tabs, "D:/Blog")).toEqual(["posts/a.md"]);
  });

  it("没有脏标签时返回空数组", () => {
    expect(dirtyRelPaths([{ path: "D:/Blog/a.md", dirty: false }], "D:/Blog")).toEqual([]);
  });
});
