import walkability from "./content/blog/posts/fifteen-minute-city.md?raw";
import frontage from "./content/blog/posts/street-frontage.md?raw";
import plainText from "./content/blog/posts/plain-text-decade.md?raw";
import notesToEssay from "./content/blog/posts/notes-to-essay.md?raw";
import laneDraft from "./content/blog/posts/lane-memory-draft.md?raw";
import migrateDraft from "./content/blog/posts/migrate-to-local-draft.md?raw";
import postsIndex from "./content/blog/posts/_index.md?raw";
import essaysIndex from "./content/blog/essays/_index.md?raw";
import rainAlley from "./content/blog/essays/rain-alley.md?raw";
import nightBus from "./content/blog/essays/night-bus.md?raw";
import about from "./content/blog/pages/about.md?raw";
import now from "./content/blog/pages/now.md?raw";
import { IMAGE_ASSETS } from "./assets";
import { BLOG_ROOT, joinPath } from "./paths";
import { seedVfsFile } from "./vfs";

export const HUGO_TOML = `baseURL = "https://notes.leizhishu.example.com/"
languageCode = "zh-CN"
defaultContentLanguage = "zh-CN"
title = "拾光集"
theme = "paper"
paginate = 12
enableRobotsTXT = true

[params]
  author = "林知遥"
  description = "一个关于城市步行、阅读与写作方法的长期博客"
  mainSections = ["posts", "essays"]
  showReadingTime = true
  showTOC = true

[taxonomies]
  tag = "tags"
  category = "categories"

[markup]
  [markup.highlight]
    style = "github-dark"
    lineNos = false

[menu]
  [[menu.main]]
    name = "文章"
    url = "/posts/"
    weight = 10
  [[menu.main]]
    name = "城市速写"
    url = "/essays/"
    weight = 20
  [[menu.main]]
    name = "此刻"
    url = "/now/"
    weight = 30
  [[menu.main]]
    name = "旧专题索引"
    url = "/topics/urban-futures/"
    weight = 40
`;

export const AUTHORS_YML = `linzhiyao:
  name: 林知遥
  role: 城市研究者 / 写作者
  bio: 关注步行尺度、街道界面与纯文本工作流。
  links:
    - label: 邮件
      url: mailto:hello@example.com
`;

export const FRIENDS_YML = `links:
  - name: 街区步行观察小组
    url: https://example.com/walk
    summary: 每月一次的城市慢走与记录实践
  - name: 纸上建筑学
    url: https://example.com/paper-arch
    summary: 关于小尺度空间与手绘的独立刊物
`;

export const TAGS_YML = `tags:
  - name: 城市
    slug: urban
  - name: 步行
    slug: walking
  - name: 建筑
    slug: architecture
  - name: 写作
    slug: writing
  - name: 工具
    slug: tools
  - name: 随笔
    slug: essay
  - name: 方法
    slug: method
  - name: 观察
    slug: observation
`;

const ARCHETYPE = `---
title: "{{ replace .Name "-" " " | title }}"
date: {{ .Date }}
draft: true
description: ""
tags: []
categories: []
---
`;

const HUGO_THEME_TOML = `name = "Paper"
license = "MIT"
licenselink = "https://opensource.org/licenses/MIT"
description = "轻盈的纸面博客主题：窄行宽、衬线标题、低干扰导航"
homepage = "https://example.com/themes/paper"
tags = ["minimal", "blog", "light", "responsive"]
features = ["toc", "code-highlight", "dark-mode"]
min_version = "0.112.0"
`;

const QUARTZ_THEME_TOML = `name = "Quartz"
license = "MIT"
description = "带一点暖灰与鼠尾草绿点缀的深色友好主题"
homepage = "https://example.com/themes/quartz"
tags = ["dark", "serif"]
`;

const README = `# 拾光集博客仓库

这是 Hugo 静态博客的内容与配置仓库。所有文章以纯文本 Markdown 保存，通过 Git 管理历史。

## 本地开发

\`\`\`bash
hugo server -D
\`\`\`

- \`content/posts/\`：正式长文与草稿
- \`content/essays/\`：千字以内的城市速写
- \`static/images/\`：封面与正文插图
- \`data/\`：作者、标签与友链数据表
`;

const GITIGNORE = `.hugo_build.lock
public/
resources/_gen/
.DS_Store
`;

export function seedBlogVfs(): void {
  const mdFiles: [string, string, string?][] = [
    ["content/posts/fifteen-minute-city.md", walkability, baselineWalk(walkability)],
    ["content/posts/street-frontage.md", frontage],
    ["content/posts/plain-text-decade.md", plainText],
    ["content/posts/notes-to-essay.md", notesToEssay],
    ["content/posts/lane-memory-draft.md", laneDraft],
    ["content/posts/migrate-to-local-draft.md", migrateDraft],
    ["content/posts/_index.md", postsIndex],
    ["content/essays/_index.md", essaysIndex],
    ["content/essays/rain-alley.md", rainAlley],
    ["content/essays/night-bus.md", nightBus],
    ["content/about.md", about],
    ["content/now.md", now],
  ];
  for (const [rel, text, base] of mdFiles) {
    seedVfsFile(joinPath(BLOG_ROOT, rel), text, base);
  }

  seedVfsFile(
    joinPath(BLOG_ROOT, "hugo.toml"),
    HUGO_TOML,
    HUGO_TOML.replace(/\s*\[\[menu\.main\]\]\s*\n\s*name = "旧专题索引"[\s\S]*$/, ""),
  );
  seedVfsFile(joinPath(BLOG_ROOT, "data/authors.yml"), AUTHORS_YML);
  seedVfsFile(joinPath(BLOG_ROOT, "data/friends.yml"), FRIENDS_YML);
  seedVfsFile(joinPath(BLOG_ROOT, "data/tags.yml"), TAGS_YML);
  seedVfsFile(joinPath(BLOG_ROOT, "archetypes/default.md"), ARCHETYPE);
  seedVfsFile(joinPath(BLOG_ROOT, "themes/paper/theme.toml"), HUGO_THEME_TOML);
  seedVfsFile(joinPath(BLOG_ROOT, "themes/quartz/theme.toml"), QUARTZ_THEME_TOML);
  seedVfsFile(joinPath(BLOG_ROOT, "README.md"), README);
  seedVfsFile(joinPath(BLOG_ROOT, ".gitignore"), GITIGNORE);
  for (const img of IMAGE_ASSETS) {
    if (img.rel.startsWith("static/images/")) {
      seedVfsFile(joinPath(BLOG_ROOT, img.rel), img.svg);
    }
  }
}

function baselineWalk(current: string): string {
  const updated = current
    .replace("cover: /images/cover-walk.svg", "cover: /images/cover-text.svg")
    .replace("## 三、评价一个街区的三张清单", "## 三、下次散步时的观察清单");
  return updated;
}

export function seedSimpleVfs(simpleTexts: [string, string][]): void {
  for (const [rel, text] of simpleTexts) {
    seedVfsFile(joinPath(BLOG_ROOT.replace("blog", "simple"), rel), text);
  }
}
