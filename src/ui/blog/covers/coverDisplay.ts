import { resolveAsset } from "../../../editor/assets";
import { hasMessage, t } from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import type { CoverRef, CoverStatus, ScoreReason } from "../../../ipc";

/** 封面相关的展示换算：图片地址、状态文案与颜色、体积、打分理由。 */

export function coverKey(path: string): string {
  return `repo:${path}`;
}

export function remoteKey(url: string): string {
  return `remote:${url}`;
}

/** 仓库封面按库根相对路径取本地可加载地址；图床封面直接用 URL。 */
export function coverSrc(cover: CoverRef | null | undefined): string | null {
  if (!cover) return null;
  if (cover.kind === "remote") return cover.url ?? cover.resolved;
  return resolveAsset(cover.resolved, { rootRelative: true });
}

/** 仓库相对路径 → 本地可加载地址（封面库、候选封面用）。 */
export function repoSrc(path: string): string {
  return resolveAsset(path, { rootRelative: true });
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

/** 打分理由文案。`kind` 由 Rust 给，缺文案时退回「其他信号」而不是白屏。 */
export function reasonText(reason: ScoreReason): string {
  const key = `covers.reason.${reason.kind}`;
  if (!hasMessage(key)) return t("covers.reason.other");
  return t(key as MessageKey, { terms: reason.terms.join("、") });
}
