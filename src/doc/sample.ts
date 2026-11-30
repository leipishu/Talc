export const SAMPLE_DOC = `---
title: 为什么我又写了一个 Markdown 编辑器
date: 2026-11-30 19:50
lastmod: 2026-11-30 19:50
tags: [工具, 写作, Rust]
categories: [随笔]
draft: false
---

市面上的 Markdown 编辑器已经够多了。Typora 排版好，Obsidian 生态强，VS Code 免费且能装插件。在这样的前提下再写一个，理由必须足够具体，否则就是自娱自乐。

我的理由只有一个：**写作时的摩擦**。

## 摩擦从哪里来

不是功能不够，是每一次打断。想插一个链接要先选中文字、再按快捷键、再填地址；想看一眼最终效果要切窗口；想提交得先打开终端。这些动作单独看都不算什么，但它们把"连续写下去"的状态切成了碎片。

> 写作最贵的不是打字速度，是重新进入状态的那三十秒。

所以这个项目的目标不是"功能更多"，而是把常用的二十个动作压缩到一次击键。

## 三个视图，一份文本

最容易做错的设计，是把源码模式和所见即所得做成两个编辑器。那样一来，撤销栈会断，光标会丢，格式会漂移。更糟的是，富文本编辑器的文档模型会**改写你的源文件**：列表符号被归一化，表格被重新对齐，空行被增删。

对放在 git 仓库里的文章，这是灾难。diff 会变得没法读。

所以这里的选择是：一个文档模型，三种呈现。

\`\`\`rust
pub struct RenderProfile {
    pub mode: ViewMode,          // Source | Hybrid | Wysiwyg
    pub marker_policy: MarkerPolicy,
    pub inline_styles: bool,
}
\`\`\`

切换视图时，改变的只是 \`RenderProfile\`，文本本身一个字节都不动。

## 预览要真

"实时预览"这四个字被用滥了。大多数编辑器的预览是**另一个渲染器**，和你的博客没有关系：你在编辑器里看到的样式，和读者看到的样式，是两套东西。

这里换了个做法：直接读你博客主题的 CSS，注入到预览容器里。

| 等级 | 方式 | 保真度 |
| --- | --- | --- |
| L1 | 内置排版 | 约 60% |
| L2 | 主题 CSS 注入 | 约 90% |
| L3 | 开发服务器直连 | 100% |

## 还差什么

- 表格的可视化编辑，目前最费时间的一块
- Vim 模式与中文输入法的共存
- 反向链接的增量索引

慢慢来。工具是拿来用的，不是拿来发布公告的。
`;

export interface TreeNode {
  name: string;
  kind: "dir" | "file";
  depth: number;
  open?: boolean;
  active?: boolean;
  flag?: string;
}

export const TREE: TreeNode[] = [
  { name: "leipishu.com", kind: "dir", depth: 0, open: true },
  { name: "source", kind: "dir", depth: 1, open: true },
  { name: "_posts", kind: "dir", depth: 2, open: true },
  { name: "为什么我又写了一个编辑器.md", kind: "file", depth: 3, active: true },
  { name: "用 CodeMirror 还是自己写.md", kind: "file", depth: 3, flag: "M" },
  { name: "前端设计笔记.md", kind: "file", depth: 3 },
  { name: "性能预算.md", kind: "file", depth: 3 },
  { name: "_drafts", kind: "dir", depth: 2, open: false },
  { name: "themes", kind: "dir", depth: 1, open: false },
  { name: "_config.yml", kind: "file", depth: 1, flag: "M" },
  { name: "package.json", kind: "file", depth: 1 },
];
