import { describe, expect, it } from "vitest";
import type { Article } from "../../ipc";
import { flattenLibrary, ROW } from "./libraryRows";
import type { LibraryRow } from "./libraryRows";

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

    expect(
      rows.map((row) => {
        if (row.kind === "group") return `#${row.id}`;
        if (row.kind === "locale") return `L:${row.key}`;
        return row.article.path;
      }),
    ).toEqual(["#drafts", "a.md", "b.md", "#pages", "c.md"]);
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

describe("flattenLibrary 语言版本", () => {
  const label = (row: LibraryRow): string => {
    if (row.kind === "group") return `#${row.id}`;
    if (row.kind === "locale") return `L:${row.key}`;
    return `${row.depth}:${row.article.path}`;
  };

  it("同一篇的多语言版本收成语言组，展开后列出全部语言文件（含默认语言本体）", () => {
    const list = flattenLibrary(
      [
        {
          id: "pages",
          label: "页面",
          items: [article("guide/faq.md"), article("en/guide/faq.md"), article("ja/guide/faq.md")],
        },
      ],
      new Set(),
      () => true,
    );
    expect(list.map(label)).toEqual([
      "#pages",
      "L:guide/faq.md",
      "1:guide/faq.md",
      "1:en/guide/faq.md",
      "1:ja/guide/faq.md",
    ]);
    const group = list[1];
    expect(group?.kind === "locale" && group.articles.map((item) => item.path)).toEqual([
      "guide/faq.md",
      "en/guide/faq.md",
      "ja/guide/faq.md",
    ]);
  });

  it("语言组收起时只留组头，不展开任何语言文件", () => {
    const list = flattenLibrary(
      [
        {
          id: "pages",
          label: "页面",
          items: [article("guide/faq.md"), article("en/guide/faq.md")],
        },
      ],
      new Set(),
      () => false,
    );
    expect(list.map(label)).toEqual(["#pages", "L:guide/faq.md"]);
    expect(list[1]).toMatchObject({ kind: "locale", open: false, key: "guide/faq.md" });
  });
});
