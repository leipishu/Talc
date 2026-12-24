import { assetVersionOf, resolveAsset } from "../../../editor/assets";
import type { MessageKey } from "../../../i18n";
import type { CoverRef, CoverStatus } from "../../../ipc";

/** 封面相关的展示换算：图片地址、状态文案与颜色、体积、打分理由。 */

export function coverKey(path: string): string {
  return `repo:${path}`;
}

export function remoteKey(url: string): string {
  return `remote:${url}`;
}

let revision = 0;

/** 每次重扫索引递增：重命名 / 缩放 / 删除后让同路径缩略图绕开 WebView 缓存。 */
export function bumpCoverRevision(): void {
  revision += 1;
}

function withRevision(url: string): string {
  // data: / blob: 自带内容且无缓存概念，追加 `?v=` 会把查询串算进数据正文导致加载失败。
  if (!revision || url.startsWith("data:") || url.startsWith("blob:")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}v=${revision}`;
}

/** 仓库封面按库根相对路径取本地可加载地址；图床封面直接用 URL。 */
export function coverSrc(cover: CoverRef | null | undefined): string | null {
  if (!cover) return null;
  if (cover.kind === "remote") return cover.url ?? cover.resolved;
  return repoSrc(cover.resolved);
}

/** 仓库相对路径 → 本地可加载地址（封面库、候选封面用）。 */
export function repoSrc(path: string): string {
  // 读取资源版本号：工作台先于编辑器挂载时，等库根与静态目录前缀到位后自动重算地址。
  assetVersionOf();
  return withRevision(resolveAsset(path, { rootRelative: true }));
}

export function coverStatusKey(status: CoverStatus): MessageKey {
  return `covers.status.${status}` as MessageKey;
}

export function coverStatusColor(status: CoverStatus): string {
  if (status === "repo") return "var(--accent)";
  if (status === "repo_missing") return "var(--danger)";
  if (status === "remote") return "var(--modified)";
  return "var(--text-3)";
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
