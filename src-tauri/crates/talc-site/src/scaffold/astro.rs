//! Astro：`astro.config.mjs` + `src/content.config.ts` + `src/content/blog/` + `src/pages/`。
//!
//! Astro 5 起内容集合必须显式声明 loader 与 schema，所以 `content.config.ts`
//! 一起写出去——只写 Markdown 的话 `astro dev` 会报"collection not found"。

use super::{html_text, js_string, package_name, NewSiteOptions, Result, Writer};

pub(super) fn write(w: &mut Writer, o: &NewSiteOptions) -> Result<()> {
    w.write("astro.config.mjs", &config(o))?;
    w.write("src/content.config.ts", CONTENT_CONFIG)?;
    w.write("src/content/blog/hello.md", &post(o))?;
    w.write("src/pages/index.astro", &home(o))?;
    w.write("src/pages/blog/[id].astro", POST_PAGE)?;
    w.write("package.json", &package(o))?;
    w.write(".gitignore", GITIGNORE)?;
    Ok(())
}

fn config(o: &NewSiteOptions) -> String {
    let url = if o.base_url.trim().is_empty() {
        "https://example.com"
    } else {
        o.base_url.trim().trim_end_matches('/')
    };
    format!(
        r#"// @ts-check
import {{ defineConfig }} from "astro/config";

export default defineConfig({{
  site: {url},
}});
"#,
        url = js_string(url),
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
description: 由 Talc 创建
pubDate: {date}
tags: []
draft: false
---

正文从这里开始。`src/content/blog/` 下的每一篇都会进左侧文章库。
"#
    )
}

fn home(o: &NewSiteOptions) -> String {
    format!(
        r#"---
import {{ getCollection }} from "astro:content";

const posts = (await getCollection("blog", ({{ data }}) => !data.draft)).sort(
  (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
);
---

<html lang="{lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{title}</title>
    <meta name="description" content={description} />
  </head>
  <body>
    <h1>{title}</h1>
    <ul>
      {{
        posts.map((post) => (
          <li>
            <a href={{`/blog/${{post.id}}/`}}>{{post.data.title}}</a>
          </li>
        ))
      }}
    </ul>
  </body>
</html>
"#,
        lang = js_string(if o.language.trim().is_empty() {
            "zh-CN"
        } else {
            o.language.trim()
        }),
        title = html_text(o.title.trim()),
        description = js_string(o.description.trim()),
    )
}

fn package(o: &NewSiteOptions) -> String {
    let name = package_name(o.title.trim(), "my-site");
    format!(
        r#"{{
  "name": "{name}",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {{
    "dev": "astro dev",
    "build": "astro build",
    "preview": "astro preview"
  }},
  "dependencies": {{
    "astro": "^5.1.0"
  }}
}}
"#
    )
}

const CONTENT_CONFIG: &str = r#"import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

/** 博客集合：Markdown 放在 `src/content/blog/`，字段就是这里声明的这些。 */
const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    pubDate: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog };
"#;

const POST_PAGE: &str = r#"---
import { getCollection, render } from "astro:content";

export async function getStaticPaths() {
  const posts = await getCollection("blog");
  return posts.map((post) => ({ params: { id: post.id }, props: { post } }));
}

const { post } = Astro.props;
const { Content } = await render(post);
---

<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{post.data.title}</title>
  </head>
  <body>
    <article>
      <h1>{post.data.title}</h1>
      <Content />
    </article>
  </body>
</html>
"#;

const GITIGNORE: &str = "node_modules/\ndist/\n.astro/\n";
