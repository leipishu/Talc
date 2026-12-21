import { describe, expect, it } from "vitest";
import type { ArticleCover, CoverImage, CoverIndex } from "../../../ipc";
import {
  filterAssignable,
  orderedImages,
  remoteSelection,
  resolveFocus,
  togglePath,
  toggleVisible,
} from "./coverRules";

function image(name: string, usedBy: string[] = []): CoverImage {
  return {
    name,
    path: `static/images/covers/${name}`,
    url: `/images/covers/${name}`,
    bytes: 100,
    width: 1600,
    height: 900,
    used_by: usedBy,
  };
}

function article(path: string, overrides: Partial<ArticleCover> = {}): ArticleCover {
  return {
    path,
    group: "content",
    kind: "post",
    title: path,
    date: "2026-12-01",
    draft: false,
    tags: [],
    categories: [],
    section: "",
    explicit: null,
    convention: null,
    effective: null,
    status: "none",
    pinned_folder: null,
    recommended_folder: null,
    folder_scores: [],
    candidates: [],
    ...overrides,
  };
}

function coverIndex(articles: ArticleCover[]): CoverIndex {
  const group = (id: string, fields: string[]) => ({
    id,
    name: id,
    dirs: [id],
    framework: "hugo",
    cover_fields: fields,
    default_folder: null,
    remote_policy: "allow" as const,
    include_pages: false,
  });
  return {
    groups: [group("content", ["cover"]), group("nested", ["cover.image"])],
    folders: [],
    articles,
    remotes: [],
    standard_size: null,
  };
}

describe("cover picker helpers", () => {
  it("orders unused covers first, then current, then used elsewhere", () => {
    const images = [
      image("z-used.jpg", ["other.md"]),
      image("b-current.jpg", ["a.md"]),
      image("a-free.jpg"),
      image("c-free.jpg"),
    ];
    const order = orderedImages(images, "a.md").map((item) => item.name);
    expect(order).toEqual(["a-free.jpg", "c-free.jpg", "b-current.jpg", "z-used.jpg"]);
  });

  it("accepts only http(s) and protocol-relative remote urls", () => {
    expect(remoteSelection(" https://i.example.com/a.jpg ")?.value).toBe(
      "https://i.example.com/a.jpg",
    );
    expect(remoteSelection("//cdn.example.com/a.jpg")?.value).toBe("//cdn.example.com/a.jpg");
    expect(remoteSelection("ftp://example.com/a.jpg")).toBeNull();
    expect(remoteSelection("")).toBeNull();
  });
});

describe("focus helpers", () => {
  it("resets filters when focusing an article or cover", () => {
    const focus = resolveFocus({ article: "content/posts/a.md" });
    expect(focus.view).toBe("articles");
    expect(focus.status).toBe("all");
    expect(focus.group).toBe("all");
    expect(focus.query).toBe("");
    expect(focus.folder).toBe("all");
    expect(focus.article).toBe("content/posts/a.md");

    const filtered = resolveFocus({
      view: "articles",
      status: "repo_missing",
      query: "x",
      group: "g",
    });
    expect(filtered.status).toBe("repo_missing");
    expect(filtered.group).toBe("g");
    expect(filtered.query).toBe("x");
    expect(filtered.article).toBeNull();
  });
});

describe("assign helpers", () => {
  it("filters by cover status and text", () => {
    const repo = {
      kind: "repo" as const,
      raw: "/images/a.png",
      field: "cover",
      resolved: "static/images/a.png",
      url: "/images/a.png",
      exists: true,
      verified: true,
      bytes: 1,
      width: 1,
      height: 1,
    };
    const list = [
      article("content/posts/a.md", { title: "极光", tags: ["旅行"] }),
      article("content/posts/b.md", { title: "技术", status: "repo", explicit: repo }),
    ];
    expect(filterAssignable(list, "", true).map((item) => item.path)).toEqual([
      "content/posts/a.md",
    ]);
    expect(filterAssignable(list, "旅行", false).map((item) => item.path)).toEqual([
      "content/posts/a.md",
    ]);
    expect(filterAssignable(list, "", false)).toHaveLength(2);
  });

  it("toggles a single path on and off", () => {
    const one = togglePath(new Set<string>(), "a.md");
    expect([...one]).toEqual(["a.md"]);
    expect([...togglePath(one, "a.md")]).toEqual([]);
  });

  it("selects only rows with a writable cover field", () => {
    const first = article("a.md");
    const second = article("b.md");
    const nested = article("c.md", { group: "nested" });
    const index = coverIndex([first, second, nested]);
    const all = toggleVisible(new Set<string>(), [first, second, nested], index);
    expect([...all].sort()).toEqual(["a.md", "b.md"]);
    expect([...toggleVisible(all, [first, second, nested], index)]).toEqual([]);
  });
});
