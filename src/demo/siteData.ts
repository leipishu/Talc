import type { DataEntry, DataFile, SiteIssue, ThemeInfo } from "../ipc";
import { AUTHORS_YML, HUGO_TOML, TAGS_YML } from "./blogData";
import { listVfsKeys, readVfs, writeVfs } from "./vfs";
import { BLOG_ROOT, joinPath, relFromRoot } from "./paths";
import { parseFront } from "./markdown";

function parseListDataEntries(text: string): DataEntry[] {
  const entries: DataEntry[] = [];
  let current: DataEntry | null = null;
  for (const line of text.split("\n")) {
    const itemMatch = /^\s{2,}-\s+(\w+):\s*(.*)$/.exec(line);
    const fieldMatch = /^\s{4,}(\w+):\s*(.*)$/.exec(line);
    if (itemMatch) {
      const key = itemMatch[2] ?? "";
      current = { key, fields: [{ name: itemMatch[1] ?? "", value: key }], writable: true };
      entries.push(current);
    } else if (fieldMatch && current) {
      current.fields.push({
        name: fieldMatch[1] ?? "",
        value: (fieldMatch[2] ?? "").replace(/^["']|["']$/g, ""),
      });
    }
  }
  return entries;
}

export function siteDataFiles(): DataFile[] {
  const read = (name: string): string => readVfs(joinPath(BLOG_ROOT, `data/${name}`)) ?? "";
  const authorsRaw = read("authors.yml") || AUTHORS_YML;
  const authors: DataEntry[] = [];
  for (const block of authorsRaw.split(/\n(?=[a-zA-Z0-9_-]+:\s*\n)/)) {
    const first = block.split("\n")[0] ?? "";
    const key = first.replace(":", "").trim();
    if (!key || !authorsRaw.includes(first)) continue;
    const name = /^ {2}name:\s*(.+)$/m.exec(block)?.[1] ?? key;
    const role = /^ {2}role:\s*(.+)$/m.exec(block)?.[1] ?? "";
    const bio = /^ {2}bio:\s*(.+)$/m.exec(block)?.[1] ?? "";
    authors.push({
      key,
      fields: [
        { name: "name", value: name },
        { name: "role", value: role },
        { name: "bio", value: bio },
      ],
      writable: true,
    });
  }
  return [
    { path: "data/authors.yml", entries: authors },
    { path: "data/friends.yml", entries: parseListDataEntries(read("friends.yml")) },
    { path: "data/tags.yml", entries: parseListDataEntries(read("tags.yml")) },
  ];
}

export function patchDataField(
  file: string,
  entry: string,
  field: string,
  value: string,
): { applied: boolean; line: number | null; reason: string | null } {
  const abs = joinPath(BLOG_ROOT, file);
  const text = readVfs(abs);
  if (!text) return { applied: false, line: null, reason: "not_found" };
  const lines = text.split("\n");
  let line = -1;
  if (file.endsWith("authors.yml")) {
    const start = lines.findIndex((row) => row === `${entry}:`);
    if (start >= 0) {
      line = lines.findIndex((row, idx) => idx > start && row.trimStart().startsWith(`${field}:`));
      if (line > 0) lines[line] = `  ${field}: ${value}`;
    }
  } else {
    const start = lines.findIndex((row) =>
      new RegExp(`^\\s+-\\s+\\w+:\\s*"?${escapeRe(entry)}"?\\s*$`).test(row),
    );
    if (start >= 0) {
      line = lines.findIndex((row, idx) => idx >= start && new RegExp(`^\\s+${field}:`).test(row));
      if (line > 0) lines[line] = `    ${field}: ${value}`;
    }
  }
  if (line < 0) return { applied: false, line: null, reason: "not_found" };
  writeVfs(abs, lines.join("\n"));
  return { applied: true, line: line + 1, reason: null };
}

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function siteThemesList(): ThemeInfo[] {
  const current =
    /^theme\s*=\s*"?([^"\n]+)"?/m
      .exec(readVfs(joinPath(BLOG_ROOT, "hugo.toml")) ?? HUGO_TOML)?.[1]
      ?.trim() ?? "paper";
  return [
    {
      name: "paper",
      path: "themes/paper",
      source: "folder",
      current: current === "paper",
      license: "MIT",
      removable: false,
      ready: true,
      note: "轻盈纸面排版 · 当前站点配置",
    },
    {
      name: "quartz",
      path: "themes/quartz",
      source: "folder",
      current: current === "quartz",
      license: "MIT",
      removable: true,
      ready: true,
      note: "暖灰与鼠尾草绿点缀 · 已在仓库内",
    },
  ];
}

export function allMarkdownRelPaths(): string[] {
  const out: string[] = [];
  for (const key of listVfsKeys()) {
    if (!key.startsWith("demo://blog/")) continue;
    const rel = relFromRoot(BLOG_ROOT, key);
    if (rel.endsWith(".md")) out.push(rel);
  }
  return out;
}

function taxonomyIssues(blogFiles: string[]): SiteIssue[] {
  const issues: SiteIssue[] = [];
  const authorsText = readVfs(joinPath(BLOG_ROOT, "data/authors.yml")) ?? AUTHORS_YML;
  const declaredAuthors = new Set(
    authorsText
      .split("\n")
      .filter((l) => !l.startsWith(" ") && l.endsWith(":"))
      .map((l) => l.replace(":", "").trim()),
  );
  const tagsText = readVfs(joinPath(BLOG_ROOT, "data/tags.yml")) ?? TAGS_YML;
  const declaredTags = new Set(
    [...tagsText.matchAll(/- name:\s*(.+)/g)].map((m) => (m[1] ?? "").trim()),
  );

  for (const rel of blogFiles) {
    const text = readVfs(joinPath(BLOG_ROOT, rel)) ?? "";
    const front = parseFront(text);
    if (!front.present) continue;
    const author = front.fields.author;
    if (author && !declaredAuthors.has(author))
      issues.push({ level: "warn", code: "undefined_author", path: rel, detail: author });
    for (const tag of front.lists.tags ?? []) {
      if (tag && !declaredTags.has(tag))
        issues.push({ level: "warn", code: "undefined_tag", path: rel, detail: tag });
    }
  }
  return issues;
}

function menuLinkIssues(blogFiles: string[]): SiteIssue[] {
  const issues: SiteIssue[] = [];
  const toml = readVfs(joinPath(BLOG_ROOT, "hugo.toml")) ?? "";
  for (const match of toml.matchAll(/url\s*=\s*"\/([^"]*\/)"\s*\n\s*weight/g)) {
    const urlPath = match[1] ?? "";
    if (urlPath.startsWith("posts") || urlPath.startsWith("essays")) continue;
    const candidate = `content/${urlPath.replace(/\/$/, "")}.md`;
    if (!blogFiles.includes(candidate))
      issues.push({
        level: "note",
        code: "sidebar_link_missing",
        path: "hugo.toml",
        detail: `/${urlPath}`,
      });
  }
  return issues;
}

export function computeSiteIssues(): SiteIssue[] {
  const blogFiles = allMarkdownRelPaths().filter((rel) => rel.startsWith("content/"));
  return [...taxonomyIssues(blogFiles), ...menuLinkIssues(blogFiles)];
}
