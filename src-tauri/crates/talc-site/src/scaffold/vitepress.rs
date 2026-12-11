//! VitePress：`docs/.vitepress/config.ts` + `docs/` 内容根 + `package.json`。
//!
//! 内容放在 `docs/`（VitePress 的惯例），画像识别出来的内容根也是 `docs`。
//! 配置是 TypeScript，写进去的只是字面量，后续在站点面板里按原文改。

use super::{js_string, package_name, yaml_string, NewSiteOptions, Result, Writer};

pub(super) fn write(w: &mut Writer, o: &NewSiteOptions, icon: bool) -> Result<()> {
    w.write("docs/.vitepress/config.ts", &config(o, icon))?;
    w.write("docs/index.md", &home(o))?;
    w.write("docs/guide/index.md", &guide(o))?;
    w.write("package.json", &package(o))?;
    w.write(".gitignore", GITIGNORE)?;
    Ok(())
}

fn config(o: &NewSiteOptions, icon: bool) -> String {
    let lang = if o.language.trim().is_empty() {
        "zh-CN"
    } else {
        o.language.trim()
    };
    let logo = if icon {
        "\n    logo: \"/logo.png\",".to_string()
    } else {
        String::new()
    };
    format!(
        r#"import {{ defineConfig }} from "vitepress";

export default defineConfig({{
  lang: {lang},
  title: {title},
  description: {description},
  themeConfig: {{{logo}
    nav: [
      {{ text: "首页", link: "/" }},
      {{ text: "指南", link: "/guide/" }},
    ],
    sidebar: {{
      "/guide/": [
        {{
          text: "指南",
          items: [{{ text: "开始", link: "/guide/" }}],
        }},
      ],
    }},
    outline: {{ label: "本页目录" }},
    docFooter: {{ prev: "上一篇", next: "下一篇" }},
  }},
}});
"#,
        lang = js_string(lang),
        title = js_string(o.title.trim()),
        description = js_string(o.description.trim()),
        logo = logo,
    )
}

fn home(o: &NewSiteOptions) -> String {
    format!(
        r#"---
layout: home

hero:
  name: {title}
  text: {description}
  tagline: 由 Talc 创建
  actions:
    - theme: brand
      text: 开始
      link: /guide/
---
"#,
        title = yaml_string(o.title.trim()),
        description = yaml_string(o.description.trim()),
    )
}

fn guide(o: &NewSiteOptions) -> String {
    format!(
        r#"# 开始

这是 {title} 的第一页。`docs/` 下的每个 Markdown 文件都是一页，
左侧文章库会按目录把它们列出来。

## 下一步

- `npm install` 之后 `npm run dev` 起本地预览
- 侧栏在 `docs/.vitepress/config.ts` 里配
"#,
        title = o.title.trim(),
    )
}

fn package(o: &NewSiteOptions) -> String {
    let name = package_name(o.title.trim(), "my-docs");
    format!(
        r#"{{
  "name": "{name}",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {{
    "dev": "vitepress dev docs",
    "build": "vitepress build docs",
    "preview": "vitepress preview docs"
  }},
  "devDependencies": {{
    "vitepress": "^1.6.3"
  }}
}}
"#
    )
}

const GITIGNORE: &str = "node_modules/\ndocs/.vitepress/cache/\ndocs/.vitepress/dist/\n";
