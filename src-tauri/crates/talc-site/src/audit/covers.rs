//! 封面相关的站点级检查：坏图、分组禁止的图床封面、多篇文章共用同一张封面。
//!
//! 只读 `scan_covers` 的结果，不额外遍历仓库；文案由前端按 `site.issue.<code>` 翻译。

use std::path::Path;

use super::SiteIssue;
use crate::covers::{scan_covers, CoverKind, CoverStatus, RemotePolicy};

pub(super) fn check_covers(root: &Path, out: &mut Vec<SiteIssue>) {
    let index = scan_covers(root);
    let forbidden: Vec<&str> = index
        .groups
        .iter()
        .filter(|group| group.remote_policy == RemotePolicy::Forbid)
        .map(|group| group.id.as_str())
        .collect();

    for article in &index.articles {
        let Some(cover) = &article.effective else {
            continue;
        };
        if article.status == CoverStatus::RepoMissing {
            out.push(SiteIssue {
                level: "warn",
                code: "cover_missing",
                path: article.path.clone(),
                detail: cover.raw.clone(),
            });
        }
        if cover.kind == CoverKind::Remote && forbidden.contains(&article.group.as_str()) {
            out.push(SiteIssue {
                level: "error",
                code: "cover_remote_forbidden",
                path: article.path.clone(),
                detail: cover.resolved.clone(),
            });
        }
    }

    for folder in &index.folders {
        for image in &folder.images {
            if image.used_by.len() > 1 {
                out.push(SiteIssue {
                    level: "note",
                    code: "cover_duplicate",
                    path: image.path.clone(),
                    detail: image.used_by.join(", "),
                });
            }
        }
    }
}
