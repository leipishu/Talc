import { openCovers } from "../../app/covers";
import { paneTab, sessions } from "../../app/modes/store";
import type { LeafId, ModeId } from "../../app/modes/types";

/** frontmatter 里可能承载封面的键：属性面板据此在行尾给一个跳转封面工作台的入口。 */
const COVER_KEYS = [
  "cover",
  "cover_image",
  "cover.image",
  "featured_image",
  "featuredImage",
  "top_img",
  "heroImage",
  "thumbnail",
  "image",
  "image_url",
  "images",
];

export function isCoverField(key: string): boolean {
  return COVER_KEYS.includes(key);
}

function relativeToRoot(root: string, path: string | null): string | null {
  if (!root || !path) return null;
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  const target = path.replace(/\\/g, "/");
  return target.startsWith(`${base}/`) ? target.slice(base.length + 1) : null;
}

/** 当前文档在封面工作台里的定位入口；非博客模式、库外文件或非封面字段返回 undefined。 */
export function coverJump(
  mode: ModeId,
  root: string | null,
  paneId: LeafId,
  key: string,
): (() => void) | undefined {
  if (mode !== "blog" || !root || !isCoverField(key)) return undefined;
  const tab = sessions[mode].tabs.find((item) => item.id === paneTab(mode, paneId));
  const relative = relativeToRoot(root, tab?.path ?? null);
  return relative ? () => openCovers(root, { view: "articles", article: relative }) : undefined;
}
