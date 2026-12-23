import type { Article, ArticleHit, ArticleSearch, Issue, Section } from "../ipc";
import type { CommandHandler, IpcArgs } from "./types";
import { str } from "./types";
import { BLOG_ROOT, canonPath, dirName, joinPath, relFromRoot, stemOf } from "./paths";
import { listVfsKeys, readVfs, writeVfs, existsVfs } from "./vfs";
import { bodyTags, parseFront } from "./markdown";

function classifyArticle(rel: string, text: string): Article["kind"] {
  const stem = stemOf(rel);
  if (stem.startsWith("_")) return "meta";
  if (rel === "README.md" || rel.startsWith("archetypes/")) return "meta";
  const front = parseFront(text);
  const pageNames = ["about", "now", "archives", "links", "contact"];
  if (pageNames.includes(stem.toLowerCase())) return "page";
  if (front.present && front.fields.date) return "post";
  return "meta";
}

function articleFromVfs(absKey: string, rel: string): Article {
  const text = readVfs(absKey) ?? "";
  const front = parseFront(text);
  const heading = front.body
    .split("\n")
    .find((line) => line.startsWith("# "))
    ?.replace(/^#\s+/, "")
    .trim();
  return {
    path: rel,
    title: front.fields.title || heading || stemOf(rel),
    date: (front.fields.date ?? "").slice(0, 10),
    draft: front.fields.draft === "true",
    tags: bodyTags(front, front.body).slice(0, 12),
    kind: classifyArticle(rel, text),
  };
}

function listArticles(): Article[] {
  return listVfsKeys()
    .filter((key) => key.startsWith(`${BLOG_ROOT}/`) && /\.md$/i.test(key))
    .map((key) => articleFromVfs(key, relFromRoot(BLOG_ROOT, key)))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

function listSections(): Section[] {
  const rels = listVfsKeys()
    .filter((key) => key.startsWith(`${BLOG_ROOT}/content/`) && key.endsWith("/_index.md"))
    .map((key) => relFromRoot(BLOG_ROOT, key));
  return rels.map((rel) => {
    const front = parseFront(readVfs(joinPath(BLOG_ROOT, rel)) ?? "");
    const dir = rel.slice("content/".length, -"/_index.md".length);
    const count = listArticles().filter(
      (a) => dir && a.path.startsWith(`content/${dir}/`) && !a.path.endsWith("_index.md"),
    ).length;
    return {
      dir: `content/${dir}`,
      title: front.fields.title || dir,
      order: front.fields.weight ? Number(front.fields.weight) : null,
      depth: dir.split("/").length,
      source: rel,
      articles: count,
    };
  });
}

function filterMisses(art: Article, filter: { key: string; value: string }): boolean {
  if (filter.key === "draft") return art.draft !== (filter.value === "true");
  if (filter.key === "kind") return art.kind !== filter.value;
  if (filter.key === "date") return !art.date.includes(filter.value);
  if (filter.key === "tag") return !art.tags.some((t) => t.includes(filter.value));
  if (filter.key === "path") return !art.path.toLowerCase().includes(filter.value.toLowerCase());
  return false;
}

function parseQueryTokens(query: string): {
  terms: string[];
  filters: { key: string; value: string }[];
} {
  const tokens = query.trim().match(/"[^"]*"|[^\s]+/g) ?? [];
  const terms: string[] = [];
  const filters: { key: string; value: string }[] = [];
  for (const raw of tokens) {
    const token = raw.replace(/^"|"$/g, "");
    const at = token.indexOf(":");
    if (at > 0 && ["draft", "kind", "date", "tag", "path"].includes(token.slice(0, at))) {
      filters.push({ key: token.slice(0, at), value: token.slice(at + 1) });
    } else if (token) terms.push(token.toLowerCase());
  }
  return { terms, filters };
}

function searchArticles(query: string): ArticleSearch {
  const { terms, filters } = parseQueryTokens(query);
  const articles = listArticles();
  const hits: ArticleHit[] = [];
  for (const art of articles) {
    if (filters.some((f) => filterMisses(art, f))) continue;
    const text = readVfs(joinPath(BLOG_ROOT, art.path)) ?? "";
    const lower = text.toLowerCase();
    if (!terms.every((t) => lower.includes(t))) continue;
    const lines = text.split("\n");
    const matchIdx = Math.max(
      0,
      lines.findIndex((line) => terms.some((t) => line.toLowerCase().includes(t))),
    );
    hits.push({
      path: art.path,
      title: art.title,
      date: art.date,
      tags: art.tags,
      draft: art.draft,
      kind: art.kind,
      line: matchIdx + 1,
      snippet: (lines[matchIdx] ?? art.title).trim().slice(0, 120),
      field: null,
    });
    if (hits.length >= 80) break;
  }
  return { hits, total: hits.length, scanned: articles.length, truncated: false };
}

function isExternalTarget(target: string): boolean {
  return /^(?:https?:|mailto:|#|data:|\/)/i.test(target);
}

function checkLinks(line: string, index: number, baseDir: string, issues: Issue[]): void {
  for (const match of line.matchAll(/(!?)\[([^\]]*)\]\(([^)]+)\)/g)) {
    const target = (match[3] ?? "").trim();
    if (!target || isExternalTarget(target)) continue;
    const clean = target.split("#")[0] ?? "";
    if (!clean || existsVfs(joinPath(baseDir, clean))) continue;
    if (match[1] === "!")
      issues.push({ level: "warn", code: "check.missing_image", detail: target, line: index + 1 });
    else if (/\.mdx?$/i.test(clean))
      issues.push({ level: "warn", code: "check.broken_link", detail: target, line: index + 1 });
  }
}

function checkDocument(args: IpcArgs): Issue[] {
  const docPath = str(args.path);
  const text = str(args.source) || str(args.text);
  const issues: Issue[] = [];
  const front = parseFront(text);
  if (!front.present)
    issues.push({ level: "warn", code: "check.no_front_matter", detail: "", line: 1 });
  else {
    for (const required of ["title", "date"]) {
      if (!front.fields[required]?.trim())
        issues.push({ level: "error", code: "check.missing_field", detail: required, line: 1 });
    }
  }
  let fenceOpen = -1;
  const baseDir = docPath
    ? dirName(canonPath(docPath))
    : dirName(joinPath(BLOG_ROOT, "content/posts/a.md"));
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trimStart().startsWith("```")) fenceOpen = fenceOpen >= 0 ? -1 : index + 1;
    checkLinks(line, index, baseDir, issues);
    if (line.includes("TODO") || line.includes("FIXME"))
      issues.push({ level: "note", code: "check.todo", detail: "", line: index + 1 });
  });
  if (fenceOpen > 0)
    issues.push({ level: "error", code: "check.unclosed_fence", detail: "", line: fenceOpen });
  return issues.sort((a, b) => a.line - b.line);
}

function newArticle(args: IpcArgs): string {
  const dir = str(args.dir) || "content/posts";
  const title = str(args.title) || "未命名文章";
  const date = str(args.date) || new Date().toISOString().slice(0, 10);
  const draft = Boolean(args.draft);
  const slug =
    title
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "-") || `post-${Date.now().toString(36)}`;
  const cleanDir = dir.startsWith("content/") ? dir : `content/${dir}`;
  const rel = `${cleanDir}/${slug}.md`;
  writeVfs(
    joinPath(BLOG_ROOT, rel),
    `---\ntitle: ${title}\ndate: ${date}\ndraft: ${draft}\ndescription: ""\ntags: []\n---\n\n# ${title}\n\n`,
  );
  return rel;
}

export const articleHandlers: Record<string, CommandHandler> = {
  list_articles: () => listArticles(),
  site_sections: () => listSections(),
  search_articles: (args) => searchArticles(str(args.query)),
  new_article: (args) => newArticle(args),
  check_document: (args) => checkDocument(args),
};
