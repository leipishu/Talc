//! Hugo：`hugo.toml` + `content/` + 一个内置起步主题。
//!
//! 主题不是装饰：Hugo 没有模板时 `hugo server` 直接报 "found no layout file"，
//! 建完打不开的站点等于没建。所以这里写一份极小的 `talc-starter` 主题
//! （四个模板 + 一份样式），保证 `hugo server` 能起来、能看见第一篇文章。
//! 想换主题随时在站点面板里装。

use super::{toml_string, NewSiteOptions, Result, Writer};

pub(super) fn write(w: &mut Writer, o: &NewSiteOptions, icon: bool) -> Result<()> {
    w.write("hugo.toml", &config(o, icon))?;
    w.write("archetypes/default.md", ARCHETYPE)?;
    w.write("content/posts/hello.md", &post(o))?;
    w.write(".gitignore", GITIGNORE)?;

    w.write("themes/talc-starter/theme.toml", &theme_meta(o))?;
    w.write("themes/talc-starter/layouts/_default/baseof.html", BASE)?;
    w.write("themes/talc-starter/layouts/_default/single.html", SINGLE)?;
    w.write("themes/talc-starter/layouts/_default/list.html", LIST)?;
    w.write("themes/talc-starter/layouts/index.html", HOME)?;
    w.write("themes/talc-starter/static/style.css", STYLE)?;
    w.dir("static")?;
    Ok(())
}

fn config(o: &NewSiteOptions, icon: bool) -> String {
    let lang = if o.language.trim().is_empty() {
        "zh-cn"
    } else {
        o.language.trim()
    };
    let base = if o.base_url.trim().is_empty() {
        "https://example.com/"
    } else {
        o.base_url.trim()
    };
    let logo = if icon {
        "\n  logo = \"/logo.png\"".to_string()
    } else {
        String::new()
    };
    format!(
        r#"baseURL = {base}
languageCode = {lang}
defaultContentLanguage = "zh"
title = {title}
theme = "talc-starter"
summaryLength = 30

[params]
  description = {description}
  author = {author}{logo}

[taxonomies]
  tag = "tags"
  category = "categories"

[markup]
  [markup.goldmark]
    [markup.goldmark.renderer]
      unsafe = true
"#,
        base = toml_string(base),
        lang = toml_string(lang),
        title = toml_string(o.title.trim()),
        description = toml_string(o.description.trim()),
        author = toml_string(o.author.trim()),
        logo = logo,
    )
}

fn theme_meta(o: &NewSiteOptions) -> String {
    format!(
        r#"name = "Talc Starter"
license = "MIT"
description = "Talc 创建站点时附带的极简主题：够读，够改。"
author = {author}
"#,
        author = toml_string(o.author.trim()),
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
title: "第一篇文章"
date: {date}
draft: false
tags: []
categories: []
---

正文从这里开始。左侧文章库会列出 `content/` 下的每一篇，站点面板可以起本地预览。

## 写下去

- `hugo new content posts/标题.md` 会用 `archetypes/default.md` 生成头部
- 主题在 `themes/talc-starter/`，改它或者换一个都可以
"#
    )
}

const ARCHETYPE: &str = r#"---
title: "{{ replace .File.ContentBaseName "-" " " | title }}"
date: {{ .Date }}
draft: true
tags: []
categories: []
---
"#;

const GITIGNORE: &str = "public/\nresources/\n.hugo_build.lock\n";

const BASE: &str = r#"<!doctype html>
<html lang="{{ site.LanguageCode | default "zh" }}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{{ if .IsHome }}{{ site.Title }}{{ else }}{{ .Title }} · {{ site.Title }}{{ end }}</title>
    {{ with site.Params.description }}<meta name="description" content="{{ . }}" />{{ end }}
    <link rel="stylesheet" href="{{ "style.css" | relURL }}" />
  </head>
  <body>
    <header class="site">
      <a class="brand" href="{{ "/" | relURL }}">{{ site.Title }}</a>
      {{ with site.Params.description }}<p class="tagline">{{ . }}</p>{{ end }}
    </header>
    <main>{{ block "main" . }}{{ end }}</main>
    <footer class="foot">
      {{ with site.Params.author }}<span>{{ . }}</span>{{ end }}
      <span>{{ now.Year }}</span>
    </footer>
  </body>
</html>
"#;

const SINGLE: &str = r#"{{ define "main" }}
<article class="post">
  <h1>{{ .Title }}</h1>
  <p class="meta">{{ .Date.Format "2006-01-02" }}</p>
  {{ .Content }}
</article>
{{ end }}
"#;

const LIST: &str = r#"{{ define "main" }}
<h1>{{ .Title }}</h1>
<ul class="posts">
  {{ range .Pages }}
  <li>
    <a href="{{ .RelPermalink }}">{{ .Title }}</a>
    <time>{{ .Date.Format "2006-01-02" }}</time>
  </li>
  {{ end }}
</ul>
{{ end }}
"#;

const HOME: &str = r#"{{ define "main" }}
<h1>{{ site.Title }}</h1>
{{ with site.Params.description }}<p class="tagline">{{ . }}</p>{{ end }}
<ul class="posts">
  {{ range where site.RegularPages "Section" "posts" }}
  <li>
    <a href="{{ .RelPermalink }}">{{ .Title }}</a>
    <time>{{ .Date.Format "2006-01-02" }}</time>
  </li>
  {{ end }}
</ul>
{{ end }}
"#;

const STYLE: &str = r#":root {
  color-scheme: light dark;
  --ink: #1c1c1e;
  --ink-soft: #6b6b70;
  --line: #e6e6ea;
  --paper: #ffffff;
}

@media (prefers-color-scheme: dark) {
  :root {
    --ink: #ececef;
    --ink-soft: #9a9aa2;
    --line: #33333a;
    --paper: #17171a;
  }
}

body {
  max-width: 680px;
  margin: 0 auto;
  padding: 48px 24px 96px;
  background: var(--paper);
  color: var(--ink);
  font: 16px/1.75 -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}

.site {
  margin-bottom: 40px;
}

.brand {
  font-size: 20px;
  font-weight: 650;
  color: inherit;
  text-decoration: none;
}

.tagline,
.meta {
  margin: 6px 0 0;
  color: var(--ink-soft);
  font-size: 13px;
}

.posts {
  padding: 0;
  list-style: none;
}

.posts li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}

.posts a {
  color: inherit;
  text-decoration: none;
}

.posts time {
  color: var(--ink-soft);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.post h1 {
  margin: 0 0 8px;
  font-size: 26px;
  line-height: 1.3;
}

.post img {
  max-width: 100%;
}

.foot {
  display: flex;
  gap: 8px;
  margin-top: 56px;
  color: var(--ink-soft);
  font-size: 12px;
}
"#;
