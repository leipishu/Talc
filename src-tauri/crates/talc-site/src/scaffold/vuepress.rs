//! VuePress：`docs/.vuepress/config.js` + `docs/README.md` + `package.json`。
//!
//! 配置写成 CommonJS 的 `.js` 而不是 `.ts`：VuePress 1.x 的 TS 配置需要额外的
//! 类型包与构建步骤，写 `.js` 则开箱即读，站点面板也能按字面量提取。

use super::{js_string, package_name, NewSiteOptions, Result, Writer};

pub(super) fn write(w: &mut Writer, o: &NewSiteOptions, icon: bool) -> Result<()> {
    w.write("docs/.vuepress/config.js", &config(o, icon))?;
    w.write("docs/README.md", &home(o))?;
    w.write("docs/guide/README.md", &guide(o))?;
    w.write("package.json", &package(o))?;
    w.write(".gitignore", GITIGNORE)?;
    Ok(())
}

fn config(o: &NewSiteOptions, icon: bool) -> String {
    let logo = if icon {
        "\n    logo: \"/logo.png\",".to_string()
    } else {
        String::new()
    };
    format!(
        r#"module.exports = {{
  title: {title},
  description: {description},
  base: "/",
  themeConfig: {{{logo}
    nav: [{{ text: "首页", link: "/" }}],
    sidebar: [{{ title: "指南", children: ["/guide/"] }}],
    lastUpdated: "最近更新",
    smoothScroll: true,
  }},
}};
"#,
        title = js_string(o.title.trim()),
        description = js_string(o.description.trim()),
        logo = logo,
    )
}

fn home(o: &NewSiteOptions) -> String {
    format!(
        r#"# {title}

{description}

- [指南](/guide/) — 从这里开始
"#,
        title = o.title.trim(),
        description = o.description.trim(),
    )
}

fn guide(o: &NewSiteOptions) -> String {
    format!(
        r#"# 指南

这是 {title} 的第一篇文档。`docs/` 下的每个 Markdown 文件都是一页，
目录索引页写成 `README.md`。

## 下一步

- `npm install` 之后 `npm run dev` 起本地预览
- 侧栏在 `docs/.vuepress/config.js` 里配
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
  "scripts": {{
    "dev": "vuepress dev docs",
    "build": "vuepress build docs"
  }},
  "devDependencies": {{
    "vuepress": "^1.9.10"
  }}
}}
"#
    )
}

const GITIGNORE: &str = "node_modules/\ndocs/.vuepress/dist/\ndocs/.vuepress/.cache/\n";
