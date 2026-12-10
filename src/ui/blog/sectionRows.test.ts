import { describe, expect, it } from "vitest";
import type { Article, Section } from "../../ipc";
import { flattenBySection, groupBySection } from "./sectionRows";

function article(path: string): Article {
  return { path, title: path, date: "2026-01-01 00:00", draft: false, tags: [], kind: "post" };
}

function section(dir: string, depth: number, title = dir): Section {
  return { dir, title, order: null, depth, source: null, articles: 0 };
}

const sections = [
  section("content/posts", 0),
  section("content/posts/series", 1),
  section("content/notes", 0),
];

describe("groupBySection", () => {
  it("归到最深的那层分节", () => {
    const nodes = groupBySection(
      [article("content/posts/a.md"), article("content/posts/series/b.md")],
      sections,
    );
    const posts = nodes.find((node) => node.dir === "content/posts");
    const series = nodes.find((node) => node.dir === "content/posts/series");
    expect(posts?.articles.map((item) => item.path)).toEqual(["content/posts/a.md"]);
    expect(series?.articles.map((item) => item.path)).toEqual(["content/posts/series/b.md"]);
  });

  it("不匹配任何分节的落到根组，且排在最前", () => {
    const nodes = groupBySection([article("content/loose.md")], sections);
    expect(nodes[0].dir).toBe("");
    expect(nodes[0].articles).toHaveLength(1);
  });

  it("没有散篇时不造根组", () => {
    const nodes = groupBySection([article("content/posts/a.md")], sections);
    expect(nodes.some((node) => node.dir === "")).toBe(false);
  });
});

describe("flattenBySection", () => {
  it("收起父目录时子目录一起隐藏", () => {
    const nodes = groupBySection(
      [article("content/posts/a.md"), article("content/posts/series/b.md")],
      sections,
    );
    const rows = flattenBySection(nodes, new Set(["content/posts"]));
    expect(rows.map((row) => row.kind)).toEqual(["dir", "dir"]);
    expect(rows.every((row) => row.kind !== "article")).toBe(true);
  });

  it("展开时目录行在文章之前，文章缩进一层", () => {
    const nodes = groupBySection([article("content/posts/a.md")], sections);
    const rows = flattenBySection(nodes, new Set());
    const dir = rows[0];
    const item = rows[1];
    expect(dir.kind).toBe("dir");
    expect(item.kind).toBe("article");
    if (item.kind === "article") expect(item.depth).toBe(1);
  });
});
