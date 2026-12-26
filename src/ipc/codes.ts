/** 由 `pnpm gen:codes` 从 `src-tauri/crates/talc-core/src/codes.rs` 生成，不要手改。
 *
 *  新增错误码：先在 Rust 的 `codes.rs` 加一行，再跑生成脚本，最后在两个
 *  语言包里补 `errors.<code>` 文案。缺文案会被 `pnpm check:codes` 拦下。 */

export const ERROR_CODES = [
  "article.unwritable",
  "assoc.failed",
  "assoc.unsupported",
  "cover.config_invalid",
  "cover.name_exists",
  "cover.name_invalid",
  "cover.unsupported_image",
  "cover.unwritable",
  "dev.proxy_failed",
  "dev.spawn_failed",
  "export.failed",
  "export.unsupported",
  "file.bad_base64",
  "file.changed",
  "file.empty",
  "file.encoding_unknown",
  "file.encoding_unsupported",
  "file.exists",
  "file.not_found",
  "file.outside_trash",
  "file.unreadable",
  "file.unwritable",
  "git.auth_failed",
  "git.bad_name",
  "git.bad_path",
  "git.bad_side",
  "git.branch_unmerged",
  "git.conflict",
  "git.detached_head",
  "git.diverged",
  "git.empty_message",
  "git.failed",
  "git.hook_failed",
  "git.identity_missing",
  "git.local_changes",
  "git.missing",
  "git.no_upstream",
  "git.non_fast_forward",
  "git.not_a_repo",
  "git.nothing_to_commit",
  "git.operation_in_progress",
  "git.patch_stale",
  "git.remote_missing",
  "git.timeout",
  "index.busy",
  "index.not_open",
  "index.serialize",
  "index.unwritable",
  "link.blocked",
  "link.failed",
  "path.cwd",
  "path.empty",
  "path.outside",
  "search.no_terms",
  "site.exists",
  "site.unknown_framework",
  "snapshot.missing",
  "snapshot.unwritable",
  "vault.not_found",
  "vault.unreadable",
  "watch.failed",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const KNOWN = new Set<string>(ERROR_CODES);

/** 把任意字符串收窄成已知错误码；不认识的一律落到 `unknown`。 */
export function asErrorCode(value: unknown): ErrorCode | "unknown" {
  return typeof value === "string" && KNOWN.has(value) ? (value as ErrorCode) : "unknown";
}
