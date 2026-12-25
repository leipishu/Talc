//! 封面索引：一次扫描产出工作台需要的全部只读数据。
//!
//! 顺序：推导封面文件夹 → 收文章并解析显式/约定封面 → 按实际使用情况回填
//! 文件夹画像与图片使用关系 → 逐篇打分、推荐文件夹与候选封面 → 汇总图床引用。

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::Path;

use super::collect::{collect_md, parent_dir, parse_raw, ParseCtx, RawArticle};
use super::config::load_config;
use super::folders::{derive_folders, list_images, FolderDef};
use super::resolve::{framework_covers_pages, remote_host, resolve_cover_fields};
use super::score::{rank_candidate, score_folder, FolderProfile};
use super::*;
use crate::articles::{root_of, ArticleKind, Classifier};
use crate::assets::{asset_dirs, AssetDir};
use crate::profile::{detect, RootKind, SiteProfile};

fn group_infos(groups: &[ScanGroup], site_framework: &str) -> (Vec<GroupInfo>, Vec<Vec<String>>) {
    let mut infos: Vec<GroupInfo> = Vec::new();
    let mut fields_per_group: Vec<Vec<String>> = Vec::new();
    for group in groups {
        let framework = group
            .framework
            .clone()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| site_framework.to_string());
        let fields = resolve_cover_fields(group, &framework);
        let include_pages = group
            .include_pages
            .unwrap_or_else(|| framework_covers_pages(&framework));
        infos.push(GroupInfo {
            id: group.id.clone(),
            name: group.name.clone(),
            dirs: group.dirs.clone(),
            framework,
            cover_fields: fields.clone(),
            default_folder: group.default_folder.clone(),
            remote_policy: group.remote_policy,
            include_pages,
        });
        fields_per_group.push(fields);
    }
    (infos, fields_per_group)
}

fn collect_raw(
    root: &Path,
    groups: &[ScanGroup],
    group_infos: &[GroupInfo],
    fields_per_group: &[Vec<String>],
    assets: &[AssetDir],
    site: Option<&SiteProfile>,
) -> Vec<RawArticle> {
    let classifier = Classifier::new(root, site);
    let mut raws: Vec<RawArticle> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for (index, (group, fields)) in groups.iter().zip(fields_per_group.iter()).enumerate() {
        for dir in &group.dirs {
            let base = if dir == "." {
                root.to_path_buf()
            } else {
                root.join(dir)
            };
            if !base.is_dir() {
                continue;
            }
            let mut paths: Vec<String> = Vec::new();
            collect_md(root, &base, group, 0, &mut paths);
            for rel in paths {
                if !seen.insert(rel.clone()) {
                    continue;
                }
                // 内容根以站点画像为准；自定义扫描组落在画像之外时按混放根处理
                let scope = site
                    .and_then(|profile| root_of(profile, &rel))
                    .map(|(item, _)| (item.path.as_str(), item.kind))
                    .unwrap_or((dir.as_str(), RootKind::Mixed));
                let ctx = ParseCtx {
                    group_dir: dir,
                    group,
                    cover_fields: fields,
                    classifier: &classifier,
                    scope,
                };
                let Some(article) = parse_raw(root, &rel, assets, &ctx) else {
                    continue;
                };
                // 仓库说明类文档永远不是封面管理对象；页面按框架策略过滤。
                if article.kind == ArticleKind::Meta {
                    continue;
                }
                let include_pages = group_infos
                    .get(index)
                    .map(|item| item.include_pages)
                    .unwrap_or(false);
                if article.kind == ArticleKind::Page && !include_pages {
                    continue;
                }
                raws.push(article);
            }
        }
    }
    raws
}

#[derive(Default)]
struct UsageMaps {
    /// 文件夹 → 已用该文件夹封面的文章标签。
    usage_tags: BTreeMap<String, BTreeSet<String>>,
    /// 文章目录 → 同目录文章正在使用的封面文件夹。
    dir_usage: BTreeMap<String, BTreeSet<String>>,
    /// 仓库图片路径 → 使用它的文章。
    image_used_by: BTreeMap<String, Vec<String>>,
    /// 图床 URL → 使用它的文章。
    remote_used_by: BTreeMap<String, Vec<String>>,
}

fn usage_maps(raws: &[RawArticle], folder_paths: &[String]) -> UsageMaps {
    let mut maps = UsageMaps::default();

    for raw in raws {
        let Some(effective) = &raw.effective else {
            continue;
        };
        match effective.kind {
            CoverKind::Repo => {
                maps.image_used_by
                    .entry(effective.resolved.clone())
                    .or_default()
                    .push(raw.path.clone());
                let folder = parent_dir(&effective.resolved);
                if folder_paths.contains(&folder) {
                    maps.usage_tags
                        .entry(folder.clone())
                        .or_default()
                        .extend(raw.tags.iter().cloned());
                    maps.dir_usage
                        .entry(parent_dir(&raw.path))
                        .or_default()
                        .insert(folder);
                }
            }
            CoverKind::Remote => {
                maps.remote_used_by
                    .entry(effective.resolved.clone())
                    .or_default()
                    .push(raw.path.clone());
            }
        }
    }
    maps
}

fn status_of(cover: &Option<CoverRef>) -> CoverStatus {
    match cover {
        None => CoverStatus::None,
        Some(item) if item.kind == CoverKind::Remote => CoverStatus::Remote,
        Some(item) if item.exists => CoverStatus::Repo,
        Some(_) => CoverStatus::RepoMissing,
    }
}

fn pick_recommended(
    pinned: &Option<String>,
    scores: &[FolderScore],
    group: Option<&ScanGroup>,
    folders: &[FolderDef],
    folder_images: &[Vec<CoverImage>],
) -> Option<String> {
    if let Some(pin) = pinned {
        return Some(pin.clone());
    }
    if let Some(top) = scores.first() {
        return Some(top.folder.clone());
    }
    if let Some(default) = group.and_then(|item| item.default_folder.as_deref()) {
        if folders.iter().any(|folder| folder.path == default) {
            return Some(default.to_string());
        }
    }
    folders
        .iter()
        .zip(folder_images.iter())
        .find(|(_, images)| !images.is_empty())
        .map(|(folder, _)| folder.path.clone())
        .or_else(|| folders.first().map(|folder| folder.path.clone()))
}

fn candidates_for(
    raw: &RawArticle,
    recommended: &Option<String>,
    folders: &[FolderDef],
    folder_images: &[Vec<CoverImage>],
) -> Vec<CoverCandidate> {
    let Some(folder) = recommended else {
        return Vec::new();
    };
    let Some(index) = folders.iter().position(|item| &item.path == folder) else {
        return Vec::new();
    };
    let mut ranked: Vec<CoverCandidate> = folder_images[index]
        .iter()
        .map(|image| CoverCandidate {
            path: image.path.clone(),
            url: image.url.clone(),
            score: rank_candidate(&raw.signature, image, &raw.path),
            used_by: image.used_by.len() as u32,
            width: image.width,
            height: image.height,
        })
        .collect();
    ranked.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.path.cmp(&b.path)));
    ranked.truncate(3);
    ranked
}

/// 扫描仓库，产出封面索引。只读，不写任何文件。
pub fn scan_covers(root: &Path) -> CoverIndex {
    let config = load_config(root);
    let profile = detect(root);
    let site_framework = profile.as_ref().map(|item| item.id).unwrap_or("custom");
    let assets = asset_dirs(root);
    let folders = derive_folders(root, &assets, &config.groups);
    let folder_paths: Vec<String> = folders.iter().map(|item| item.path.clone()).collect();
    let (groups, fields_per_group) = group_infos(&config.groups, site_framework);

    let raws = collect_raw(
        root,
        &config.groups,
        &groups,
        &fields_per_group,
        &assets,
        profile.as_ref(),
    );
    let mut folder_images: Vec<Vec<CoverImage>> =
        folders.iter().map(|f| list_images(root, f)).collect();
    let usage = usage_maps(&raws, &folder_paths);

    for images in folder_images.iter_mut() {
        for image in images.iter_mut() {
            if let Some(users) = usage.image_used_by.get(&image.path) {
                image.used_by = users.clone();
            }
        }
    }

    let profiles: Vec<FolderProfile> = folders
        .iter()
        .map(|def| {
            let tags = usage
                .usage_tags
                .get(&def.path)
                .map(|set| set.iter().cloned().collect())
                .unwrap_or_default();
            FolderProfile::new(&def.path, &def.keywords, tags)
        })
        .collect();

    let mut articles: Vec<ArticleCover> = Vec::new();
    for raw in &raws {
        let article_dir = parent_dir(&raw.path);
        let mut scores: Vec<FolderScore> = Vec::new();
        for (index, profile) in profiles.iter().enumerate() {
            let dir_hit = usage
                .dir_usage
                .get(&article_dir)
                .map(|set| set.contains(&folders[index].path))
                .unwrap_or(false);
            let (score, reasons) = score_folder(&raw.signature, profile, dir_hit);
            if score > 0 {
                scores.push(FolderScore {
                    folder: folders[index].path.clone(),
                    score,
                    reasons,
                });
            }
        }
        scores.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.folder.cmp(&b.folder)));
        scores.truncate(8);

        let pinned = config
            .pins
            .get(&raw.path)
            .cloned()
            .filter(|folder| folder_paths.contains(folder));
        if let Some(pin) = &pinned {
            scores.retain(|item| &item.folder != pin);
            scores.insert(
                0,
                FolderScore {
                    folder: pin.clone(),
                    score: 100,
                    reasons: vec![ScoreReason {
                        kind: "pin".to_string(),
                        terms: Vec::new(),
                        points: 100,
                    }],
                },
            );
            scores.truncate(8);
        }

        let group = config.groups.iter().find(|item| item.id == raw.group_id);
        let recommended = pick_recommended(&pinned, &scores, group, &folders, &folder_images);
        let candidates = candidates_for(raw, &recommended, &folders, &folder_images);

        articles.push(ArticleCover {
            path: raw.path.clone(),
            group: raw.group_id.clone(),
            kind: raw.kind,
            title: raw.title.clone(),
            date: raw.date.clone(),
            draft: raw.draft,
            tags: raw.tags.clone(),
            categories: raw.categories.clone(),
            section: raw.section.clone(),
            explicit: raw.explicit.clone(),
            convention: raw.convention.clone(),
            effective: raw.effective.clone(),
            status: status_of(&raw.effective),
            pinned_folder: pinned,
            recommended_folder: recommended,
            folder_scores: scores,
            candidates,
        });
    }

    let mut remotes: Vec<RemoteCover> = usage
        .remote_used_by
        .into_iter()
        .map(|(url, used_by)| RemoteCover {
            host: remote_host(&url).unwrap_or_default(),
            url,
            used_by,
        })
        .collect();
    remotes.sort_by(|a, b| {
        b.used_by
            .len()
            .cmp(&a.used_by.len())
            .then_with(|| a.url.cmp(&b.url))
    });

    let folder_infos: Vec<CoverFolderInfo> = folders
        .into_iter()
        .zip(folder_images)
        .map(|(def, images)| CoverFolderInfo {
            path: def.path,
            url: def.url,
            exists: def.exists,
            keywords: def.keywords,
            images,
        })
        .collect();

    CoverIndex {
        groups,
        folders: folder_infos,
        articles,
        remotes,
        standard_size: config.standard_size,
    }
}
