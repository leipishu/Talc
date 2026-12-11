//! Hexo：没有分节，`categories` 是层级，资源目录与文章同名。

use std::path::Path;

use super::*;

pub(super) fn detect(root: &Path) -> Option<SiteProfile> {
    let marker = found(root, &["_config.yml", "_config.yaml"])?;
    if !all_present(root, &["source/_posts"]) {
        return None;
    }

    let mut configs = vec![cfg(
        marker.clone(),
        ConfigRole::Site,
        ParseMode::Strict,
        true,
    )];

    // Hexo 5 起主题配置可以外置到站点根：`_config.next.yml`、`_config.butterfly.yml`。
    // 这是用户改得最多的文件，优先级高于 themes/<t>/_config.yml。
    for path in files_in(root, ".", &["yml", "yaml"]) {
        if path.starts_with("_config.") && path != marker {
            configs.push(cfg(path, ConfigRole::Theme, ParseMode::Strict, true));
        }
    }

    // 主题自带的 `_config.yml` 同样是用户要改的东西（换配色、开评论都在这里）。
    // 以前标成只读，理由是"站点根的同名配置覆盖它"——但站点根不一定有，
    // 而且代码编辑器改的就是这一份原文，标只读只会让人无处下手。
    for theme in dirs_in(root, "themes") {
        for name in ["_config.yml", "_config.yaml"] {
            let relative = format!("themes/{theme}/{name}");
            if exists(root, &relative) {
                configs.push(cfg(relative, ConfigRole::Theme, ParseMode::Strict, true));
            }
        }
        for path in files_in(root, &format!("themes/{theme}/languages"), &["yml", "yaml"]) {
            configs.push(cfg(path, ConfigRole::I18n, ParseMode::Strict, true));
        }
    }

    for dir in ["_data", "source/_data"] {
        for path in files_in(root, dir, &["yml", "yaml", "json"]) {
            configs.push(cfg(path, ConfigRole::Data, ParseMode::Strict, true));
        }
    }

    Some(SiteProfile {
        id: "hexo",
        name: "Hexo",
        marker,
        front_matter: "yaml",
        roots: roots(&[
            ("source/_posts", RootKind::Blog),
            ("source/_drafts", RootKind::Blog),
        ]),
        configs,
        sections: sections(
            &["index.md"],
            &["index.md"],
            &["title"],
            None,
            None,
            BundleRule::SiblingStem,
        ),
        taxonomies: taxonomies(&[("categories", true), ("tags", false)]),
        template: first_file(root, "scaffolds", &["post.md"]),
    })
}
