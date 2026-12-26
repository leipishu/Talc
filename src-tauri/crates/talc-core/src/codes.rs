//! 稳定错误码目录。
//!
//! `AppError::code` 是唯一跨 IPC 的机器可读标识：前端拿它查自己的词典
//! （`src/i18n`），`detail` 只进日志。所以码表必须集中——散落的字面量改一个
//! 拼写，前端就会掉进兜底文案，而编译器不会报错。
//!
//! 新增一个码的步骤：在这里加一行 → 跑 `pnpm gen:codes` 更新
//! `src/ipc/codes.ts` → 在 `zh-CN.json` / `en-US.json` 里加
//! `errors.<code>` 文案（缺键会被 `pnpm check:i18n` 拦下）。

macro_rules! error_codes {
    ($($name:ident => $value:literal),* $(,)?) => {
        $(
            #[doc = concat!("`", $value, "`")]
            pub const $name: &str = $value;
        )*

        /// 全部错误码，按字母序。前端据此生成联合类型，CI 据此校验 i18n 覆盖。
        pub const ALL: &[&str] = &[$($value),*];
    };
}

error_codes! {
    ARTICLE_UNWRITABLE => "article.unwritable",
    ASSOC_FAILED => "assoc.failed",
    ASSOC_UNSUPPORTED => "assoc.unsupported",
    COVER_CONFIG_INVALID => "cover.config_invalid",
    COVER_NAME_EXISTS => "cover.name_exists",
    COVER_NAME_INVALID => "cover.name_invalid",
    COVER_UNSUPPORTED_IMAGE => "cover.unsupported_image",
    COVER_UNWRITABLE => "cover.unwritable",
    DEV_PROXY_FAILED => "dev.proxy_failed",
    DEV_SPAWN_FAILED => "dev.spawn_failed",
    EXPORT_FAILED => "export.failed",
    EXPORT_UNSUPPORTED => "export.unsupported",
    FILE_BAD_BASE64 => "file.bad_base64",
    FILE_CHANGED => "file.changed",
    FILE_EMPTY => "file.empty",
    FILE_ENCODING_UNKNOWN => "file.encoding_unknown",
    FILE_ENCODING_UNSUPPORTED => "file.encoding_unsupported",
    FILE_EXISTS => "file.exists",
    FILE_NOT_FOUND => "file.not_found",
    FILE_OUTSIDE_TRASH => "file.outside_trash",
    FILE_UNREADABLE => "file.unreadable",
    FILE_UNWRITABLE => "file.unwritable",
    GIT_AUTH_FAILED => "git.auth_failed",
    GIT_BAD_NAME => "git.bad_name",
    GIT_BAD_PATH => "git.bad_path",
    GIT_BAD_SIDE => "git.bad_side",
    GIT_BRANCH_UNMERGED => "git.branch_unmerged",
    GIT_CONFLICT => "git.conflict",
    GIT_DETACHED_HEAD => "git.detached_head",
    GIT_DIVERGED => "git.diverged",
    GIT_EMPTY_MESSAGE => "git.empty_message",
    GIT_FAILED => "git.failed",
    GIT_HOOK_FAILED => "git.hook_failed",
    GIT_IDENTITY_MISSING => "git.identity_missing",
    GIT_LOCAL_CHANGES => "git.local_changes",
    GIT_MISSING => "git.missing",
    GIT_NO_UPSTREAM => "git.no_upstream",
    GIT_NON_FAST_FORWARD => "git.non_fast_forward",
    GIT_NOT_A_REPO => "git.not_a_repo",
    GIT_NOTHING_TO_COMMIT => "git.nothing_to_commit",
    GIT_OPERATION_IN_PROGRESS => "git.operation_in_progress",
    GIT_PATCH_STALE => "git.patch_stale",
    GIT_REMOTE_MISSING => "git.remote_missing",
    GIT_TIMEOUT => "git.timeout",
    INDEX_BUSY => "index.busy",
    INDEX_NOT_OPEN => "index.not_open",
    INDEX_SERIALIZE => "index.serialize",
    INDEX_UNWRITABLE => "index.unwritable",
    LINK_BLOCKED => "link.blocked",
    LINK_FAILED => "link.failed",
    PATH_CWD => "path.cwd",
    PATH_EMPTY => "path.empty",
    PATH_OUTSIDE => "path.outside",
    SEARCH_NO_TERMS => "search.no_terms",
    SITE_EXISTS => "site.exists",
    SITE_UNKNOWN_FRAMEWORK => "site.unknown_framework",
    SNAPSHOT_MISSING => "snapshot.missing",
    SNAPSHOT_UNWRITABLE => "snapshot.unwritable",
    VAULT_NOT_FOUND => "vault.not_found",
    VAULT_UNREADABLE => "vault.unreadable",
    WATCH_FAILED => "watch.failed",
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_are_sorted_and_unique() {
        let mut sorted = ALL.to_vec();
        sorted.sort_unstable();
        assert_eq!(sorted, ALL.to_vec(), "ALL 必须按字母序，方便 review 时对比");
        sorted.dedup();
        assert_eq!(sorted.len(), ALL.len(), "错误码不能重复");
    }

    #[test]
    fn codes_are_dot_separated() {
        for code in ALL {
            assert!(
                code.split('.').all(|part| !part.is_empty()),
                "{code} 必须是 <域>.<原因> 的点分形式"
            );
        }
    }
}
