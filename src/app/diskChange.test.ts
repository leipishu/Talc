import { describe, expect, it } from "vitest";
import { judgeDisk, snapshotRootFor, writeGuardFor } from "./diskChange";

/** 四种判定的分界线：`saved` 这一条是自动保存与冲突提示共存的关键。 */
describe("judgeDisk", () => {
  it("磁盘与缓冲区一致：什么都不用做", () => {
    expect(judgeDisk({ disk: "a", text: "a", saved: "a", dirty: false })).toBe("same");
  });

  it("磁盘等于上次写下的版本：自动保存自己的写盘，不算外部改动", () => {
    // 用户写完 "a" 之后自动保存落盘，紧接着又敲了 "b"
    expect(judgeDisk({ disk: "a", text: "ab", saved: "a", dirty: true })).toBe("self");
  });

  it("磁盘既不是缓冲区也不是上次保存的版本，且本地有改动：冲突", () => {
    expect(judgeDisk({ disk: "x", text: "ab", saved: "a", dirty: true })).toBe("conflict");
  });

  it("只有磁盘变了：直接重载", () => {
    expect(judgeDisk({ disk: "x", text: "a", saved: "a", dirty: false })).toBe("reload");
  });

  it("缓冲区领先但磁盘仍是已保存版本：不提示，也不清脏标记", () => {
    // 这条覆盖连续输入期间的每一次自动保存——旧逻辑会在这里误报冲突
    const verdict = judgeDisk({ disk: "line", text: "line 2", saved: "line", dirty: true });
    expect(verdict).toBe("self");
  });
});

describe("writeGuardFor", () => {
  it("快照根：博客用仓库根，简单模式跟文件所在目录，缺根时退回父目录", () => {
    expect(snapshotRootFor("blog", "D:/blog", "D:/blog/posts/a.md")).toBe("D:/blog");
    expect(snapshotRootFor("blog", null, "D:/blog/posts/a.md")).toBe("D:/blog/posts");
    expect(snapshotRootFor("simple", "D:/other", "D:/notes/a.md")).toBe("D:/notes");
  });

  it("写盘守卫带上快照根、预期 mtime 与原始编码", () => {
    expect(
      writeGuardFor({
        modeId: "blog",
        root: "D:/blog",
        target: "D:/blog/a.md",
        expectedMtime: 123,
        encoding: "gb18030",
      }),
    ).toEqual({ root: "D:/blog", expectedMtime: 123, encoding: "gb18030" });
    expect(
      writeGuardFor({
        modeId: "simple",
        root: "D:/other",
        target: "D:/notes/a.md",
        expectedMtime: 1,
        encoding: "",
      }),
    ).toEqual({ root: "D:/notes", expectedMtime: 1, encoding: "utf-8" });
  });
});
