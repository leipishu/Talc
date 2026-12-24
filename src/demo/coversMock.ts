import type {
  ArticleCover,
  CoverConfig,
  CoverImage,
  CoverIndex,
  CoverRef,
  GroupInfo,
} from "../ipc";
import type { CommandHandler } from "./types";
import { num, str } from "./types";
import { BLOG_ROOT, joinPath } from "./paths";
import { listVfsKeys, readVfs, writeVfs } from "./vfs";
import { parseFront, replaceFrontField } from "./markdown";
import { IMAGE_ASSETS, findImage } from "./assets";

const GROUP: GroupInfo = {
  id: "posts",
  name: "文章",
  dirs: ["content/posts", "content/essays"],
  framework: "hugo",
  cover_fields: ["cover"],
  default_folder: "static/images",
  remote_policy: "allow",
  include_pages: true,
};

/** 仓库相对路径 → 站点 URL（与桌面端 `url_for_path` 同口径：写入 front-matter 的封面值）。
 *  图片预览不走这个字段，由 `coverSrc` / `repoSrc` 经 `resolved` 转本地可加载地址。 */
function siteUrlOf(rel: string): string {
  return rel.startsWith("static/images/")
    ? `/images/${rel.slice("static/images/".length)}`
    : `/${rel}`;
}

function toCoverRef(raw: string, field: string): CoverRef {
  const found = findImage(raw) ?? IMAGE_ASSETS.find((item) => raw.endsWith(item.name));
  return {
    kind: "repo",
    raw,
    field,
    resolved: found?.rel ?? raw.replace(/^\//, ""),
    url: found ? siteUrlOf(found.rel) : null,
    exists: Boolean(found),
    verified: Boolean(found),
    bytes: found ? found.svg.length : null,
    width: found?.width ?? null,
    height: found?.height ?? null,
  };
}

function candidateImages(limit: number) {
  return IMAGE_ASSETS.filter((i) => i.rel.startsWith("static/images/"))
    .slice(0, limit)
    .map((img, index) => ({
      path: img.rel,
      url: siteUrlOf(img.rel),
      score: 90 - index * 12,
      used_by: index % 3,
      width: img.width,
      height: img.height,
    }));
}

function buildArticleCover(key: string, index: number): ArticleCover | null {
  const rel = key.slice(`${BLOG_ROOT}/`.length);
  if (!rel.startsWith("content/") || rel.endsWith("_index.md")) return null;
  const text = readVfs(key) ?? "";
  const front = parseFront(text);
  if (!front.present) return null;
  const kind = rel.split("/").length === 2 ? "page" : "post";
  const explicitRaw = front.fields.cover;
  const explicit = explicitRaw ? toCoverRef(explicitRaw, "cover") : null;
  return {
    path: rel,
    group: "posts",
    kind,
    title: front.fields.title || rel,
    date: (front.fields.date ?? "").slice(0, 10),
    draft: front.fields.draft === "true",
    tags: front.lists.tags ?? [],
    categories: front.lists.categories ?? [],
    section: rel.split("/").slice(0, -1).join("/"),
    explicit,
    convention: null,
    effective: explicit,
    status: explicit ? "repo" : "none",
    pinned_folder: null,
    recommended_folder: "static/images",
    folder_scores: [{ folder: "static/images", score: 40 + (index % 3) * 15, reasons: [] }],
    candidates: candidateImages(3),
  };
}

export function buildCoverIndex(): CoverIndex {
  const keys = listVfsKeys().filter(
    (k) => k.startsWith(`${BLOG_ROOT}/content/`) && k.endsWith(".md"),
  );
  const articles: ArticleCover[] = [];
  for (const key of keys) {
    const item = buildArticleCover(key, articles.length);
    if (item) articles.push(item);
  }
  const images: CoverImage[] = IMAGE_ASSETS.filter((i) => i.rel.startsWith("static/images/")).map(
    (img) => ({
      name: img.name,
      path: img.rel,
      url: siteUrlOf(img.rel),
      bytes: img.svg.length,
      width: img.width,
      height: img.height,
      used_by: articles.filter((a) => a.effective?.resolved === img.rel).map((a) => a.path),
    }),
  );
  return {
    groups: [GROUP],
    folders: [
      { path: "static/images", url: "/images", exists: true, keywords: ["封面", "插图"], images },
    ],
    articles,
    remotes: [],
    standard_size: { width: 1200, height: 630 },
  };
}

function coverConfig(): CoverConfig {
  return {
    version: 1,
    groups: [
      {
        id: "posts",
        name: "文章",
        dirs: ["content/posts", "content/essays"],
        exclude: [],
        framework: "hugo",
        cover_fields: ["cover"],
        cover_folders: ["static/images"],
        default_folder: "static/images",
        folder_keywords: { "static/images": ["封面", "插图"] },
        remote_policy: "allow",
        include_pages: true,
      },
    ],
    pins: {},
    standard_size: { width: 1200, height: 630 },
  };
}

function assignCover(article: string, field: string, value: string) {
  const abs = joinPath(BLOG_ROOT, article);
  const text = readVfs(abs);
  if (text === null)
    return { article, applied: false, line: null, reason: "not_found", backup: null };
  const next = value
    ? replaceFrontField(text, field, `"${value}"`)
    : text.replace(new RegExp(`^${field}:.*\\n`, "m"), "");
  writeVfs(abs, next);
  const line = next.split("\n").findIndex((l) => l.startsWith(`${field}:`)) + 1;
  return {
    article,
    applied: true,
    line: line || 1,
    reason: null,
    backup: `.talc/backups/${Date.now().toString(36)}`,
  };
}

export const coversHandlers: Record<string, CommandHandler> = {
  covers_scan: () => buildCoverIndex(),
  covers_config: () => coverConfig(),
  covers_set_config: () => coverConfig(),
  covers_assign: (args) =>
    assignCover(str(args.article), str(args.field, "cover") || "cover", str(args.value)),
  covers_assign_many: (args) => {
    const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
    return items.map((item) =>
      assignCover(str(item.article), str(item.field, "cover") || "cover", str(item.value)),
    );
  },
  covers_remove: (args) => assignCover(str(args.article), str(args.field, "cover") || "cover", ""),
  covers_undo: (args) => str(args.backup),
  covers_import: (args) => {
    const name = str(args.from).split("/").pop() || "cover.png";
    const folder = str(args.folder, "static/images");
    const path = `${folder}/${name}`;
    return {
      name,
      path,
      url: siteUrlOf(path),
      bytes: 0,
      width: 1200,
      height: 630,
      used_by: [],
    };
  },
  covers_resize: (args) => {
    const path = str(args.path);
    const width = num(args.width, 1200);
    const height = num(args.height, 630);
    return {
      path,
      url: siteUrlOf(path),
      width,
      height,
      bytes: 0,
      backup: `${path}.orig`,
    };
  },
  covers_delete: (args) => ({ path: str(args.path), deleted: false, cleared: [], blocked: [] }),
  covers_rename: (args) => ({
    path: str(args.path),
    new_path: str(args.path),
    new_url: siteUrlOf(str(args.path)),
    renamed: false,
    updated: [],
    blocked: [],
  }),
};
