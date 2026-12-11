//! Hexo：`_config.yml` + `source/_posts` + `scaffolds/` + `package.json`。
//!
//! Hexo 是 Node 项目，没有依赖就跑不起来，所以这里把 `package.json` 一起写出去：
//! 用户装完依赖（`npm install`）就能 `hexo server`。骨架本身是完整的，
//! 不装依赖也能被 Talc 识别、编辑、提交。

use super::{package_name, yaml_string, NewSiteOptions, Result, Writer};

pub(super) fn write(w: &mut Writer, o: &NewSiteOptions) -> Result<()> {
    w.write("_config.yml", &config(o))?;
    w.write("source/_posts/hello.md", &post(o))?;
    w.write("scaffolds/post.md", SCAFFOLD_POST)?;
    w.write("scaffolds/draft.md", SCAFFOLD_DRAFT)?;
    w.write("package.json", &package(o))?;
    w.write(".gitignore", GITIGNORE)?;
    w.dir("source/images")?;
    Ok(())
}

fn config(o: &NewSiteOptions) -> String {
    let url = if o.base_url.trim().is_empty() {
        "https://example.com"
    } else {
        o.base_url.trim().trim_end_matches('/')
    };
    let lang = if o.language.trim().is_empty() {
        "zh-CN"
    } else {
        o.language.trim()
    };
    format!(
        r#"# Hexo 站点配置。完整键表见 https://hexo.io/docs/configuration
title: {title}
subtitle: ''
description: {description}
keywords:
author: {author}
language: {lang}
timezone: ''

# URL
url: {url}
root: /
permalink: :year/:month/:day/:title/
permalink_defaults:
pretty_urls:
  trailing_index: true
  trailing_html: true

# 目录
source_dir: source
public_dir: public
tag_dir: tags
archive_dir: archives
category_dir: categories
code_dir: downloads/code
i18n_dir: :lang
skip_render:

# 写作
new_post_name: :title.md
default_layout: post
titlecase: false
external_link:
  enable: true
  field: site
  exclude:
filename_case: 0
render_drafts: false
post_asset_folder: false
relative_link: false
future: true
highlight:
  enable: true
  line_number: true
  auto_detect: false
  tab_replace: ''
  wrap: true
  hljs: false
prismjs:
  enable: false
  preprocess: true
  line_number: true
  tab_replace: ''

# 首页与分页
index_generator:
  path: ''
  per_page: 10
  order_by: -date
default_category: uncategorized
category_map:
tag_map:

# 元数据
meta_generator: true
date_format: YYYY-MM-DD
time_format: HH:mm:ss
updated_option: 'mtime'

per_page: 10
pagination_dir: page

include:
exclude:
ignore:

# 主题：换成 themes/ 下的目录名即可
theme: landscape

deploy:
  type: ''
"#,
        title = yaml_string(o.title.trim()),
        description = yaml_string(o.description.trim()),
        author = yaml_string(o.author.trim()),
        lang = yaml_string(lang),
        url = yaml_string(url),
    )
}

fn post(o: &NewSiteOptions) -> String {
    let date = if o.date.trim().is_empty() {
        "2026-01-01"
    } else {
        o.date.trim()
    };
    format!(
        r#"---
title: 第一篇文章
date: {date} 00:00:00
tags: []
categories: []
published: true
---

正文从这里开始。`source/_posts/` 下的每一篇都会出现在左侧文章库。

## 继续写

- `hexo new post 标题` 会用 `scaffolds/post.md` 生成头部
- 主题在 `themes/`，默认的 `landscape` 需要装依赖后才会出现
"#
    )
}

fn package(o: &NewSiteOptions) -> String {
    let name = package_name(o.title.trim(), "my-blog");
    format!(
        r#"{{
  "name": "{name}",
  "version": "1.0.0",
  "private": true,
  "scripts": {{
    "build": "hexo generate",
    "clean": "hexo clean",
    "deploy": "hexo deploy",
    "server": "hexo server"
  }},
  "hexo": {{
    "version": "7.3.0"
  }},
  "dependencies": {{
    "hexo": "^7.3.0",
    "hexo-deployer-git": "^4.0.0",
    "hexo-renderer-ejs": "^2.0.0",
    "hexo-renderer-marked": "^6.0.0",
    "hexo-renderer-stylus": "^3.0.0",
    "hexo-server": "^3.0.0"
  }}
}}
"#
    )
}

const SCAFFOLD_POST: &str = r#"---
title: {{ title }}
date: {{ date }}
tags:
categories:
published: true
---
"#;

const SCAFFOLD_DRAFT: &str = r#"---
title: {{ title }}
tags:
---
"#;

const GITIGNORE: &str = "node_modules/\npublic/\ndb.json\n";
