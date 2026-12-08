import { describe, expect, it } from "vitest";
import type { Article } from "../../ipc";
import { flattenLibrary, ROW } from "./libraryRows";

function article(path: string): Article {
  return {
    path,
    title: path,
    date: "2026-01-01",
    draft: false,
    tags: [],
    kind: "post",
  };
}

describe("flattenLibrary", () => {
  it("分组头自己占一行，组内文章按原顺序铺开", () => {
    const rows = flattenLibrary(
      [
        { id: "drafts", label: "草稿", items: [article("a.md"), article("b.md")] },
        { id: "pages", label: "页面", items: [article("c.md")] },
      ],
      new Set(),
    );

    expect(rows.map((row) => (row.kind === "group" ? `#${row.id}` : row.article.path))).toEqual([
      "#drafts",
      "a.md",
      "b.md",
      "#pages",
      "c.md",
    ]);
  });

  it("收起的组只留分组头，空组整组消失", () => {
    const rows = flattenLibrary(
      [
        { id: "drafts", label: "草稿", items: [article("a.md")] },
        { id: "meta", label: "仓库文件", items: [article("b.md")] },
        { id: "pages", label: "页面", items: [] },
      ],
      new Set(["meta"]),
    );

    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ kind: "group", id: "meta", open: false, count: 1 });
  });

  it("行高与 CSS 对齐：28px 是 .art-item / .art-group 的实际高度", () => {
    expect(ROW).toBe(28);
  });
});
