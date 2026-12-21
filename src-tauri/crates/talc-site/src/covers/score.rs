//! 内容打分：给文章签名，给封面文件夹画像，算出「优先展示哪个文件夹」。
//!
//! 打分是启发式而不是模型：权重写死为常量，每一项都产出结构化理由，
//! 用户固定（pin）永远压过分数。无信号得 0 分，由扫描层退回默认文件夹。

use super::{CoverImage, ScoreReason};

/// 文件夹路径里不携带主题信息的通用段，不参与关键词匹配。
const GENERIC_SEGMENTS: [&str; 19] = [
    "covers",
    "cover",
    "images",
    "image",
    "img",
    "banners",
    "banner",
    "thumbnails",
    "thumbnail",
    "static",
    "public",
    "assets",
    "source",
    "content",
    "posts",
    "post",
    "src",
    "docs",
    "media",
];

/// 各项权重，加起来 100。
const W_TAG: f64 = 40.0;
const W_KEYWORD: f64 = 25.0;
const W_SECTION: f64 = 15.0;
const W_USAGE: f64 = 20.0;

/// 文章内容签名：打分只看这一份，不再回读文件。
#[derive(Debug, Clone)]
pub(crate) struct Signature {
    /// 小写去重后的标签与分类。
    pub tags: Vec<String>,
    /// 标题与 slug 的词元，用来和封面文件名比对。
    pub title_tokens: Vec<String>,
    /// 标题 + slug + 摘要 + 正文摘录（小写），关键词命中在它上面找。
    pub haystack: String,
    /// 目录路径的各段（小写），用于目录亲和判断。
    pub sections: Vec<String>,
}

fn push_unique(out: &mut Vec<String>, value: String) {
    if !value.is_empty() && !out.contains(&value) {
        out.push(value);
    }
}

pub(crate) fn tokens_of(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    for ch in text.chars() {
        if ch.is_alphanumeric() {
            current.extend(ch.to_lowercase());
        } else if !current.is_empty() {
            push_unique(&mut out, std::mem::take(&mut current));
        }
    }
    push_unique(&mut out, current);
    out
}

impl Signature {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn new(
        title: &str,
        slug: &str,
        summary: &str,
        excerpt: &str,
        tags: &[String],
        categories: &[String],
        article_path: &str,
    ) -> Self {
        let mut lowered: Vec<String> = Vec::new();
        for tag in tags.iter().chain(categories.iter()) {
            push_unique(&mut lowered, tag.trim().to_lowercase());
        }
        let mut title_tokens: Vec<String> = Vec::new();
        for token in tokens_of(title).into_iter().chain(tokens_of(slug)) {
            push_unique(&mut title_tokens, token);
        }
        let haystack = format!("{title} {slug} {summary} {excerpt}").to_lowercase();
        let mut sections: Vec<String> = Vec::new();
        let dir = article_path
            .rsplit_once('/')
            .map(|(dir, _)| dir)
            .unwrap_or("");
        for segment in dir.split('/') {
            push_unique(&mut sections, segment.to_lowercase());
        }
        Self {
            tags: lowered,
            title_tokens,
            haystack,
            sections,
        }
    }
}

/// 两个词是否算命中：相等，或长度都 ≥ 2 且互相包含（中文词常见包含关系）。
pub(crate) fn term_match(a: &str, b: &str) -> bool {
    if a.is_empty() || b.is_empty() {
        return false;
    }
    if a == b {
        return true;
    }
    let long_enough = a.chars().count() >= 2 && b.chars().count() >= 2;
    long_enough && (a.contains(b) || b.contains(a))
}

/// 文件夹画像：目录名分词 + 配置关键词，再加上「已用该文件夹的文章标签」。
#[derive(Debug, Clone)]
pub(crate) struct FolderProfile {
    /// 目录名分词 + 配置关键词（小写去重）。关键词匹配与目录亲和只看它。
    pub terms: Vec<String>,
    /// `terms` ∪ 使用标签。标签命中在它上面找。
    pub vocab: Vec<String>,
    pub usage_tags: Vec<String>,
}

fn folder_name_tokens(path: &str) -> Vec<String> {
    for segment in path.rsplit('/') {
        let lower = segment.trim().to_lowercase();
        if lower.is_empty() || GENERIC_SEGMENTS.contains(&lower.as_str()) {
            continue;
        }
        let tokens = tokens_of(&lower);
        if !tokens.is_empty() {
            return tokens;
        }
    }
    Vec::new()
}

impl FolderProfile {
    pub(crate) fn new(path: &str, keywords: &[String], usage_tags: Vec<String>) -> Self {
        let mut terms: Vec<String> = Vec::new();
        for token in folder_name_tokens(path) {
            push_unique(&mut terms, token);
        }
        for keyword in keywords {
            push_unique(&mut terms, keyword.trim().to_lowercase());
        }
        let mut vocab = terms.clone();
        for tag in &usage_tags {
            push_unique(&mut vocab, tag.trim().to_lowercase());
        }
        Self {
            terms,
            vocab,
            usage_tags,
        }
    }
}

fn tag_component(sig: &Signature, profile: &FolderProfile) -> Option<ScoreReason> {
    if sig.tags.is_empty() {
        return None;
    }
    let matched: Vec<String> = sig
        .tags
        .iter()
        .filter(|tag| profile.vocab.iter().any(|term| term_match(tag, term)))
        .cloned()
        .collect();
    if matched.is_empty() {
        return None;
    }
    let ratio = matched.len() as f64 / sig.tags.len() as f64;
    let points = (ratio * W_TAG).round() as u32;
    (points > 0).then(|| ScoreReason {
        kind: "tag".to_string(),
        terms: matched.into_iter().take(3).collect(),
        points,
    })
}

fn keyword_component(sig: &Signature, profile: &FolderProfile) -> Option<ScoreReason> {
    let matched: Vec<String> = profile
        .terms
        .iter()
        .filter(|term| term.chars().count() >= 2 && sig.haystack.contains(term.as_str()))
        .cloned()
        .collect();
    if matched.is_empty() {
        return None;
    }
    // 命中两个词即满分，避免长正文堆词刷分
    let ratio = (matched.len() as f64 / 2.0).min(1.0);
    let points = (ratio * W_KEYWORD).round() as u32;
    (points > 0).then(|| ScoreReason {
        kind: "keyword".to_string(),
        terms: matched.into_iter().take(3).collect(),
        points,
    })
}

fn section_component(
    sig: &Signature,
    profile: &FolderProfile,
    dir_hit: bool,
) -> Option<ScoreReason> {
    let matched: Vec<String> = sig
        .sections
        .iter()
        .filter(|segment| {
            profile
                .terms
                .iter()
                .any(|term| term.chars().count() >= 2 && term_match(segment, term))
        })
        .cloned()
        .collect();
    if !dir_hit && matched.is_empty() {
        return None;
    }
    Some(ScoreReason {
        kind: "section".to_string(),
        terms: matched.into_iter().take(3).collect(),
        points: W_SECTION.round() as u32,
    })
}

fn usage_component(sig: &Signature, profile: &FolderProfile) -> Option<ScoreReason> {
    if sig.tags.is_empty() || profile.usage_tags.is_empty() {
        return None;
    }
    let matched: Vec<String> = sig
        .tags
        .iter()
        .filter(|tag| {
            profile
                .usage_tags
                .iter()
                .any(|used| term_match(tag, &used.to_lowercase()))
        })
        .cloned()
        .collect();
    if matched.is_empty() {
        return None;
    }
    let ratio = matched.len() as f64 / sig.tags.len() as f64;
    let points = (ratio * W_USAGE).round() as u32;
    (points > 0).then(|| ScoreReason {
        kind: "usage".to_string(),
        terms: matched.into_iter().take(3).collect(),
        points,
    })
}

/// 一个文件夹对一篇文章的得分（0–100）与理由。`dir_hit` 表示同目录已有文章用它。
pub(crate) fn score_folder(
    sig: &Signature,
    profile: &FolderProfile,
    dir_hit: bool,
) -> (u32, Vec<ScoreReason>) {
    let reasons: Vec<ScoreReason> = [
        tag_component(sig, profile),
        keyword_component(sig, profile),
        section_component(sig, profile, dir_hit),
        usage_component(sig, profile),
    ]
    .into_iter()
    .flatten()
    .collect();
    let total: u32 = reasons.iter().map(|reason| reason.points).sum();
    (total.min(100), reasons)
}

/// 推荐文件夹内部的封面排序：未使用优先，其次文件名与标题词元贴合、宽高比接近 16:9。
pub(crate) fn rank_candidate(sig: &Signature, image: &CoverImage, article_path: &str) -> u32 {
    let mut score: u32 = if image.used_by.is_empty() {
        40
    } else if image.used_by.iter().any(|path| path == article_path) {
        20
    } else {
        0
    };

    let stem = image
        .name
        .rsplit_once('.')
        .map(|(name, _)| name)
        .unwrap_or(&image.name);
    let stem_tokens = tokens_of(stem);
    if !stem_tokens.is_empty() {
        let hits = stem_tokens
            .iter()
            .filter(|token| {
                sig.title_tokens
                    .iter()
                    .any(|title| term_match(token, title))
            })
            .count();
        let ratio = hits as f64 / stem_tokens.len() as f64;
        score += (ratio * 30.0).round() as u32;
    }

    if let (Some(width), Some(height)) = (image.width, image.height) {
        if width > 0 && height > 0 {
            let ratio = width as f64 / height as f64;
            let target = 16.0 / 9.0;
            let diff = ((ratio - target).abs() / target).min(1.0);
            score += ((1.0 - diff) * 15.0).round() as u32;
        }
    }
    score.min(100)
}
