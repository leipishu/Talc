# 第三方组件与许可声明

Talc 本身采用 MIT / Apache-2.0 双许可。本项目依赖的组件均采用宽松许可或弱 copyleft
许可，没有发现要求本项目整体改用 GPL/AGPL 的依赖。以下列出直接依赖的许可归属与
分发时需要注意的义务。

## Rust 侧

| 组件                                          | 版本 | 许可                           |
| --------------------------------------------- | ---- | ------------------------------ |
| `tauri`、`tauri-build`、`tauri-plugin-dialog` | 2.x  | MIT OR Apache-2.0              |
| `tauri-plugin-single-instance`                | 2.x  | MIT OR Apache-2.0              |
| `winreg`                                      | 0.55 | MIT                            |
| `git2`                                        | 0.20 | MIT OR Apache-2.0              |
| `libgit2-sys`（绑定 crate）                   | 0.18 | MIT OR Apache-2.0              |
| `libgit2`（上述 crate 链接的原生库）          | 1.9  | LGPL-2.1，带 linking exception |
| `pulldown-cmark`                              | 0.12 | MIT                            |
| `serde`、`serde_json`                         | 1.x  | MIT OR Apache-2.0              |
| `encoding_rs`                                 | 0.8  | MIT OR Apache-2.0              |

libgit2 以 LGPL-2.1 发布，但其 `COPYING` 文件附有 linking exception：允许将编译后的
库链接进其他程序并分发组合产物，不受 GPL/LGPL 的链接限制。分发二进制时仍须随附
libgit2 的许可文本（`COPYING`），并保留其版权声明；若修改了 libgit2 源码，须按
LGPL-2.1 提供相应源码。本项目通过 cargo registry 获取未修改的 crate，源码可通过
`cargo vendor` 或 crate 仓库取得。

间接依赖里另有一组 MPL-2.0 组件（`cssparser`、`selectors`、`dtoa-short`、
`option-ext`、`dwrote`、`cbindgen`），全部来自桌面壳的样式 / 字体栈与构建期工具，
不是本仓库直接引入的；它们按 MPL-2.0 原样分发，未修改源码。`deny.toml` 的
`[licenses]` 里对它们做了放行并注明原因，直接依赖仍按下面的口径评审。

`talc-converter` 下载远程图片时通过 `ureq` 的 `native-tls` 特性间接引入
`webpki-root-certs`（Mozilla CA 根证书数据包），许可为 CDLA-Permissive-2.0；
它是宽松的数据许可，只包含证书清单，不包含可执行代码，同样在 `deny.toml` 中
放行并注明。

## TypeScript 侧

| 组件                                                                    | 许可              |
| ----------------------------------------------------------------------- | ----------------- |
| CodeMirror 6 系列（`@codemirror/*`）                                    | MIT               |
| Lezer 系列（`@lezer/*`）                                                | MIT               |
| `solid-js`、`markdown-it`、`vite`                                       | MIT               |
| `@tauri-apps/api`、`@tauri-apps/cli`、`@tauri-apps/plugin-dialog`       | MIT OR Apache-2.0 |
| `highlight.js`                                                          | BSD-3-Clause      |
| `katex`（数学公式渲染）                                                 | MIT               |
| `mathlive`（公式所见即所得输入，字体为 KaTeX 字体）                     | MIT               |
| `mermaid`（图表渲染，含 `cytoscape` 等间接依赖）                        | MIT               |
| 开发工具（`typescript`、`eslint`、`prettier`、`lefthook`、`vitest` 等） | MIT / Apache-2.0  |

## 品牌图标

"新建博客"向导里的六个框架图标是各家官方标志，只用于指代"这是哪个框架"：不改形状、
不改配色，也不用于暗示任何背书。商标归各自项目所有。

| 框架                                     | 来源                                                                                 | 许可                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------- |
| Hugo、Hexo、VitePress、Docusaurus、Astro | [simple-icons](https://github.com/simple-icons/simple-icons)（`icons/*.svg`）        | 图标本身 CC0 1.0；商标归各自项目 |
| VuePress                                 | [vuejs/vuepress](https://github.com/vuejs/vuepress) `docs/.vuepress/public/logo.png` | MIT                              |

## 平台组件

Linux 构建依赖系统提供的 WebKit2GTK 等组件，它们有自己的许可（LGPL-2.1 及
相关条款），由相应发行版负责；Talc 不重新分发这些系统库。

## 新增依赖的要求

新增依赖前确认其许可属于 MIT、Apache-2.0、BSD 或 ISC；引入 GPL/AGPL/MPL 等
强 copyleft 组件须先在 PR 中说明并单独评审。许可信息变更时同步更新本文件。
